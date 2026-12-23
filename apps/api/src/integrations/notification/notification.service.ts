import type { PrismaClient, Prisma } from '@prisma/client';
import nodemailer, { type Transporter } from 'nodemailer';
import { EvolutionClient } from './evolution';
import { enviarWebPush, InscricaoPushExpirada, type ChavesVapid, type InscricaoPush } from './web-push';
import type { FastifyBaseLogger } from 'fastify';
import type { EventBus } from '@/lib/events';

export type CanalEnvio = 'PUSH' | 'EMAIL' | 'WHATSAPP' | 'SMS';

export interface NotificarInput {
  tenantId: string;
  userId: string;
  tipo: string; // VENCIMENTO, PAGAMENTO_CONFIRMADO, BLOQUEIO, DESBLOQUEIO, BATERIA_BAIXA, SAIDA_CERCA, SUPORTE...
  titulo: string;
  corpo: string;
  dados?: Record<string, unknown>;
  canais?: CanalEnvio[];
  /** Mesmo valor = não envia de novo (ex.: `lembrete-2:<pagamentoId>`). */
  chaveDedupe?: string;
}

/** Transportes externos — cada um é um ponto de extensão (TODO(notificacao)). */
export interface NotificationTransports {
  /** Notificação do navegador para um aparelho. Inscrição que não existe mais lança `InscricaoPushExpirada`. */
  push(inscricao: InscricaoPush, titulo: string, corpo: string, dados?: Record<string, unknown>): Promise<void>;
  email(para: string, assunto: string, texto: string): Promise<void>;
  whatsapp(telefone: string, texto: string): Promise<void>;
}

/** Só registra em log (dev/testes). */
export const logTransports = (log: FastifyBaseLogger): NotificationTransports => ({
  push: async (inscricao, titulo) => log.info({ endpoint: inscricao.endpoint.slice(0, 40), titulo }, '[push:log]'),
  email: async (para, assunto) => log.info({ para, assunto }, '[email:log]'),
  whatsapp: async (telefone, texto) => log.info({ telefone, texto: texto.slice(0, 40) }, '[whatsapp:log]'),
});

/** Transportes reais. O push é o Web Push padrão (VAPID), aceito por Chrome, Edge, Firefox e Safari. */
export const realTransports = (cfg: {
  vapid?: ChavesVapid;
  smtpUrl?: string;
  /** Remetente dos e-mails (ex.: "Mobloc <nao-responda@mobtec.com.br>"). */
  smtpFrom?: string;
  whatsappUrl?: string;
  whatsappToken?: string;
  /** Com `evolution`, envia pela Evolution API (whatsappUrl = servidor, whatsappToken = apikey). */
  whatsappProvedor?: 'evolution' | 'generico';
  whatsappInstancia?: string;
  log: FastifyBaseLogger;
  fetchImpl?: typeof fetch;
}): NotificationTransports => {
  const http = cfg.fetchImpl ?? fetch;
  let smtp: Transporter | null = null;
  return {
  async push(inscricao, titulo, corpo, dados) {
    if (!cfg.vapid) {
      cfg.log.warn('Push não enviado: chaves VAPID ausentes');
      return;
    }
    await enviarWebPush(cfg.vapid, inscricao, { titulo, corpo, dados });
  },
  async email(para, assunto, texto) {
    if (!cfg.smtpUrl) {
      cfg.log.warn({ para, assunto }, 'E-mail não enviado: SMTP não configurado');
      return;
    }
    smtp ??= nodemailer.createTransport(cfg.smtpUrl);
    await smtp.sendMail({ from: cfg.smtpFrom ?? 'Mobloc <nao-responda@mobloc.local>', to: para, subject: assunto, text: texto });
  },
  async whatsapp(telefone, texto) {
    if (!cfg.whatsappUrl) {
      cfg.log.warn({ telefone }, 'WhatsApp não enviado: provedor ainda não configurado');
      return;
    }
    if (cfg.whatsappProvedor === 'evolution') {
      await new EvolutionClient({ baseUrl: cfg.whatsappUrl, apiKey: cfg.whatsappToken ?? '', instancia: cfg.whatsappInstancia || 'mobloc', fetchImpl: http }).enviarTexto(telefone, texto);
      return;
    }
    // Provedor genérico: endpoint próprio que recebe { to, text } com Bearer.
    const res = await http(cfg.whatsappUrl, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${cfg.whatsappToken ?? ''}` },
      body: JSON.stringify({ to: telefone, text: texto }),
      signal: AbortSignal.timeout(8000),
    });
    if (!res.ok) throw new Error(`WhatsApp HTTP ${res.status}`);
  },
  };
};

/** Testa as credenciais SMTP sem enviar e-mail (handshake + autenticação). */
export async function verificarSmtp(smtpUrl: string): Promise<void> {
  const t = nodemailer.createTransport(smtpUrl, { connectionTimeout: 10_000, greetingTimeout: 10_000 });
  try {
    await t.verify();
  } finally {
    t.close();
  }
}

/**
 * Notificações: grava `Notificacao` (histórico no app) e dispara os canais.
 * Falha de envio nunca derruba a operação de negócio.
 */
export class NotificationService {
  constructor(
    private readonly prisma: PrismaClient,
    private readonly transports: NotificationTransports,
    private readonly events: EventBus,
    private readonly log: FastifyBaseLogger,
  ) {}

  /** Transportes por empresa (Configurações → Integrações). Sem isso, usa os do servidor. */
  private porEmpresa: ((tenantId: string) => Promise<NotificationTransports>) | null = null;
  usarTransportesPorEmpresa(fn: (tenantId: string) => Promise<NotificationTransports>) {
    this.porEmpresa = fn;
  }

  async notificar(input: NotificarInput): Promise<{ id: string } | null> {
    const canais = input.canais ?? ['PUSH'];
    let notif: { id: string };
    try {
      notif = await this.prisma.notificacao.create({
        data: {
          tenantId: input.tenantId,
          userId: input.userId,
          tipo: input.tipo,
          titulo: input.titulo,
          corpo: input.corpo,
          dados: (input.dados ?? undefined) as Prisma.InputJsonValue | undefined,
          canal: canais[0] ?? 'PUSH',
          chaveDedupe: input.chaveDedupe ?? null,
        },
        select: { id: true },
      });
    } catch (err) {
      if ((err as { code?: string }).code === 'P2002') return null; // já notificado (dedupe)
      throw err;
    }

    const user = await this.prisma.user.findUnique({
      where: { id: input.userId },
      select: { email: true, telefone: true, inscricoesPush: { select: { endpoint: true, p256dh: true, auth: true } } },
    });
    const erros: string[] = [];
    const transports = this.porEmpresa ? await this.porEmpresa(input.tenantId).catch(() => this.transports) : this.transports;
    for (const canal of canais) {
      try {
        if (canal === 'PUSH' && user?.inscricoesPush.length) await this.pushTodos(transports, user.inscricoesPush, input);
        if (canal === 'EMAIL' && user?.email) await transports.email(user.email, input.titulo, input.corpo);
        if ((canal === 'WHATSAPP' || canal === 'SMS') && user?.telefone) await transports.whatsapp(user.telefone, `${input.titulo}\n${input.corpo}`);
      } catch (err) {
        erros.push(`${canal}: ${(err as Error).message}`);
        this.log.warn({ err, canal, userId: input.userId }, 'Falha ao enviar notificação');
      }
    }
    await this.prisma.notificacao.update({
      where: { id: notif.id },
      data: { enviadaEm: new Date(), erro: erros.length ? erros.join('; ') : null },
    });
    this.events.emit('notificacao.criada', { tenantId: input.tenantId, userId: input.userId, notificacaoId: notif.id, titulo: input.titulo });
    return notif;
  }

  /** Envia a todos os aparelhos inscritos; apaga as inscrições que o serviço de push diz não existirem mais. */
  private async pushTodos(transports: NotificationTransports, inscricoes: InscricaoPush[], input: NotificarInput) {
    let enviados = 0;
    let ultimoErro: unknown = null;
    for (const i of inscricoes) {
      try {
        await transports.push(i, input.titulo, input.corpo, input.dados);
        enviados++;
      } catch (err) {
        if (err instanceof InscricaoPushExpirada) await this.prisma.inscricaoPush.deleteMany({ where: { endpoint: i.endpoint } });
        else ultimoErro = err;
      }
    }
    if (!enviados && ultimoErro) throw ultimoErro;
  }

  /** Notifica todos os usuários internos com os perfis informados (ex.: central de operação). */
  async notificarEquipe(tenantId: string, roles: string[], msg: Omit<NotificarInput, 'tenantId' | 'userId'>) {
    const equipe = await this.prisma.user.findMany({
      where: { tenantId, role: { in: roles as never[] }, ativo: true, deletedAt: null },
      select: { id: true },
    });
    for (const u of equipe) {
      await this.notificar({ ...msg, tenantId, userId: u.id, chaveDedupe: msg.chaveDedupe ? `${msg.chaveDedupe}:${u.id}` : undefined });
    }
  }
}
