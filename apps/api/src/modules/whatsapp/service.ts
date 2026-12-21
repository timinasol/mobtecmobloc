import { createHmac, timingSafeEqual } from 'node:crypto';
import type { FastifyBaseLogger } from 'fastify';
import type { PrismaClient } from '@prisma/client';
import { BusinessRuleError, ExternalServiceError } from '@/lib/errors';
import type { EventBus } from '@/lib/events';
import { forTenant } from '@/lib/prisma';
import { EvolutionError, type EvolutionClient } from '@/integrations/notification';

export interface WhatsappDeps {
  prisma: PrismaClient;
  events: EventBus;
  log: FastifyBaseLogger;
  /** Evolution da empresa (integração WhatsApp ativa com o provedor Evolution). */
  evolution: (tenantId: string) => Promise<EvolutionClient | null>;
  /** Segredo do servidor para assinar o cabeçalho do webhook (JWT_SECRET). */
  segredo: string;
  /** Endereço da API visto pela Evolution (WHATSAPP_WEBHOOK_BASE_URL). */
  webhookBaseUrl?: string;
}

/** Mensagem do WhatsApp lida do evento da Evolution (messages.upsert / send.message). */
export interface MensagemLida {
  waId: string;
  telefone: string;
  deMim: boolean;
  nome: string | null;
  texto: string;
  tipo: string;
  enviadaEm: Date;
}

const CABECALHO = 'x-mobloc-whatsapp';
const EVENTOS_MENSAGEM = new Set(['messages.upsert', 'send.message']);

const s = (v: unknown) => (typeof v === 'string' && v.trim() ? v.trim() : null);

/** Texto para a equipe a partir do conteúdo da mensagem (mídia vira um rótulo; reações e protocolo são ignorados). */
function textoDaMensagem(tipo: string, m: Record<string, Record<string, unknown> | string | undefined>): string | null {
  const campo = (k: string) => (typeof m[k] === 'object' && m[k] ? (m[k] as Record<string, unknown>) : null);
  if (tipo === 'reactionMessage' || tipo === 'protocolMessage' || tipo === 'senderKeyDistributionMessage' || tipo === 'messageContextInfo') return null;
  const conversa = s(m.conversation) ?? s(campo('extendedTextMessage')?.text);
  if (conversa) return conversa;
  const legenda = (k: string) => s(campo(k)?.caption);
  switch (tipo) {
    case 'imageMessage': return `📷 Foto${legenda('imageMessage') ? `: ${legenda('imageMessage')}` : ''}`;
    case 'videoMessage': return `🎥 Vídeo${legenda('videoMessage') ? `: ${legenda('videoMessage')}` : ''}`;
    case 'audioMessage': return '🎤 Áudio';
    case 'documentMessage': return `📄 Documento${s(campo('documentMessage')?.fileName) ? `: ${s(campo('documentMessage')?.fileName)}` : ''}`;
    case 'stickerMessage': return 'Figurinha';
    case 'locationMessage': return '📍 Localização';
    case 'liveLocationMessage': return '📍 Localização em tempo real';
    case 'contactMessage': return `👤 Contato${s(campo('contactMessage')?.displayName) ? `: ${s(campo('contactMessage')?.displayName)}` : ''}`;
    default: return tipo && tipo !== 'unknown' ? 'Mensagem que o painel não mostra (abra no celular)' : null;
  }
}

/**
 * Lê um evento de mensagem da Evolution v2 (payload `{ event, instance, data }`, `data` = mensagem do Baileys
 * preparada: key, pushName, message, messageType, messageTimestamp). Grupos, status e canais são ignorados.
 */
export function lerMensagemEvolution(corpo: unknown): MensagemLida | null {
  const b = (corpo ?? {}) as { event?: string; data?: Record<string, unknown> };
  if (!EVENTOS_MENSAGEM.has(String(b.event ?? '').toLowerCase())) return null;
  const d = (b.data ?? {}) as { key?: { id?: string; remoteJid?: string; remoteJidAlt?: string; fromMe?: boolean }; pushName?: string; message?: Record<string, never>; messageType?: string; messageTimestamp?: number | string };
  const waId = s(d.key?.id);
  let jid = s(d.key?.remoteJid);
  if (jid?.endsWith('@lid') && s(d.key?.remoteJidAlt)) jid = s(d.key?.remoteJidAlt);
  if (!waId || !jid || !/@(s\.whatsapp\.net|c\.us|lid)$/.test(jid)) return null;
  const telefone = jid.split('@')[0]!.split(':')[0]!.replace(/\D/g, '');
  if (!telefone) return null;
  const tipo = s(d.messageType) ?? 'unknown';
  const texto = textoDaMensagem(tipo, (d.message ?? {}) as Record<string, string>);
  if (!texto) return null;
  const deMim = d.key?.fromMe === true;
  const ts = Number(d.messageTimestamp);
  return {
    waId,
    telefone,
    deMim,
    nome: deMim ? null : s(d.pushName),
    texto: texto.slice(0, 4000),
    tipo: tipo === 'conversation' || tipo === 'extendedTextMessage' ? 'texto' : tipo.replace(/Message$/, ''),
    // O WhatsApp manda o horário em segundos: ao vivo vale a hora de chegada (mantém a ordem); atrasada, a do WhatsApp.
    enviadaEm: Number.isFinite(ts) && ts > 0 && Math.abs(Date.now() - ts * 1000) > 60_000 ? new Date(ts * 1000) : new Date(),
  };
}

/** DDD + 8 últimos dígitos: o WhatsApp às vezes devolve celulares antigos sem o 9. */
export function chaveTelefone(telefone: string): string | null {
  let d = telefone.replace(/\D/g, '');
  if (d.length >= 12 && d.startsWith('55')) d = d.slice(2);
  if (d.length < 10) return null;
  return d.slice(0, 2) + d.slice(-8);
}

export class WhatsappService {
  /** Webhook já configurado na Evolution por empresa (neste processo). */
  private readonly webhookOk = new Map<string, string>();

  constructor(private readonly d: WhatsappDeps) {}

  assinatura(tenantId: string): string {
    return createHmac('sha256', this.d.segredo).update(`whatsapp-webhook:${tenantId}`).digest('hex');
  }

  assinaturaValida(tenantId: string, recebida: string | undefined): boolean {
    if (!recebida) return false;
    const a = Buffer.from(this.assinatura(tenantId));
    const b = Buffer.from(recebida);
    return a.length === b.length && timingSafeEqual(a, b);
  }

  get cabecalho() {
    return CABECALHO;
  }

  get tempoRealDisponivel() {
    return !!this.d.webhookBaseUrl;
  }

  /**
   * Garante que a Evolution avisa a API (mensagens e conexão). Idempotente; refeito quando a instância muda.
   * Sem WHATSAPP_WEBHOOK_BASE_URL, não faz nada (o painel avisa que o tempo real está desligado).
   */
  async garantirWebhook(tenantId: string, evo: EvolutionClient, forcar = false): Promise<boolean> {
    if (!this.d.webhookBaseUrl) return false;
    const url = `${this.d.webhookBaseUrl.replace(/\/+$/, '')}/api/v1/webhooks/whatsapp/${tenantId}`;
    const chave = `${url}|${evo.instancia}`;
    if (!forcar && this.webhookOk.get(tenantId) === chave) return true;
    try {
      await evo.configurarWebhook(url, { [CABECALHO]: this.assinatura(tenantId) });
      this.webhookOk.set(tenantId, chave);
      return true;
    } catch (err) {
      this.d.log.warn({ err, tenantId }, 'Não foi possível configurar o webhook do WhatsApp na Evolution');
      return false;
    }
  }

  /** Cliente da empresa pelo telefone (DDD + 8 últimos dígitos). */
  private async clientePorTelefone(tenantId: string, telefone: string): Promise<string | null> {
    const chave = chaveTelefone(telefone);
    if (!chave) return null;
    const candidatos = await this.d.prisma.user.findMany({
      where: { tenantId, role: 'CLIENTE', deletedAt: null, telefone: { not: null } },
      select: { id: true, telefone: true },
      take: 5000,
    });
    return candidatos.find((c) => c.telefone && chaveTelefone(c.telefone) === chave)?.id ?? null;
  }

  /** Grava a mensagem (sem duplicar) e avisa o painel em tempo real. */
  async registrar(tenantId: string, m: MensagemLida, autorId: string | null = null) {
    const db = forTenant(this.d.prisma, tenantId);
    const existente = await db.mensagemWhatsapp.findFirst({ where: { tenantId, waId: m.waId } });
    if (existente) {
      if (autorId && !existente.autorId) await db.mensagemWhatsapp.updateMany({ where: { id: existente.id, tenantId }, data: { autorId } });
      return existente;
    }
    const anterior = await db.mensagemWhatsapp.findFirst({ where: { tenantId, telefone: m.telefone }, orderBy: { enviadaEm: 'desc' }, select: { clienteId: true, nome: true } });
    const clienteId = anterior?.clienteId ?? (await this.clientePorTelefone(tenantId, m.telefone));
    try {
      const criada = await db.mensagemWhatsapp.create({
        data: { tenantId, waId: m.waId, telefone: m.telefone, nome: m.nome ?? (m.deMim ? null : anterior?.nome ?? null), deMim: m.deMim, texto: m.texto, tipo: m.tipo, clienteId, autorId, enviadaEm: m.enviadaEm, ...(m.deMim ? { lidaEm: new Date() } : {}) },
      });
      this.d.events.emit('whatsapp.mensagem', {
        tenantId,
        telefone: criada.telefone,
        mensagem: { id: criada.id, texto: criada.texto, deMim: criada.deMim, nome: criada.nome, tipo: criada.tipo, enviadaEm: criada.enviadaEm, clienteId: criada.clienteId },
      });
      return criada;
    } catch (err) {
      // Webhook e resposta do envio chegando juntos: a outra gravação venceu.
      if ((err as { code?: string }).code === 'P2002') return db.mensagemWhatsapp.findFirstOrThrow({ where: { tenantId, waId: m.waId } });
      throw err;
    }
  }

  /** Evento vindo da Evolution (já autenticado pela rota). */
  async processarWebhook(tenantId: string, corpo: unknown): Promise<'MENSAGEM' | 'CONEXAO' | 'IGNORADO'> {
    const b = (corpo ?? {}) as { event?: string; data?: { state?: string } };
    const evento = String(b.event ?? '').toLowerCase();
    if (evento === 'connection.update') {
      const st = b.data?.state;
      const estado = st === 'open' ? 'conectado' : st === 'connecting' ? 'conectando' : 'desconectado';
      this.d.events.emit('whatsapp.conexao', { tenantId, estado });
      return 'CONEXAO';
    }
    const m = lerMensagemEvolution(corpo);
    if (!m) return 'IGNORADO';
    await this.registrar(tenantId, m);
    return 'MENSAGEM';
  }

  /** Para a tela de conversas: o número está conectado e as mensagens chegam em tempo real? */
  async situacao(tenantId: string): Promise<{ estado: 'conectado' | 'conectando' | 'desconectado' | 'sem_instancia' | 'sem_integracao'; tempoReal: boolean }> {
    const evo = await this.d.evolution(tenantId);
    if (!evo) return { estado: 'sem_integracao', tempoReal: false };
    try {
      const estado = await evo.estado();
      return { estado, tempoReal: estado === 'conectado' ? await this.garantirWebhook(tenantId, evo) : false };
    } catch (err) {
      this.d.log.warn({ err, tenantId }, 'Evolution indisponível ao consultar a situação do WhatsApp');
      return { estado: 'desconectado', tempoReal: false };
    }
  }

  /** Caixa de conversas: última mensagem por telefone, com o cliente (se achado) e as não lidas. */
  async conversas(tenantId: string, busca?: string) {
    const db = forTenant(this.d.prisma, tenantId);
    const ultimas = await db.mensagemWhatsapp.findMany({
      where: { tenantId },
      orderBy: { enviadaEm: 'desc' },
      distinct: ['telefone'],
      take: 300,
      include: { cliente: { select: { id: true, nome: true } } },
    });
    const naoLidas = await db.mensagemWhatsapp.groupBy({ by: ['telefone'], where: { tenantId, deMim: false, lidaEm: null }, _count: true });
    const nomes = await db.mensagemWhatsapp.findMany({ where: { tenantId, deMim: false, nome: { not: null }, telefone: { in: ultimas.map((u) => u.telefone) } }, orderBy: { enviadaEm: 'desc' }, distinct: ['telefone'], select: { telefone: true, nome: true } });
    const mapaNome = new Map(nomes.map((n) => [n.telefone, n.nome]));
    const mapa = new Map(naoLidas.map((n) => [n.telefone, n._count]));
    const termo = busca?.trim().toLowerCase();
    return ultimas
      .map((u) => ({
        telefone: u.telefone,
        nome: u.cliente?.nome ?? mapaNome.get(u.telefone) ?? null,
        cliente: u.cliente,
        ultimaMensagem: { texto: u.texto, deMim: u.deMim, enviadaEm: u.enviadaEm },
        naoLidas: mapa.get(u.telefone) ?? 0,
      }))
      .filter((c) => !termo || c.telefone.includes(termo.replace(/\D/g, '') || '§') || (c.nome ?? '').toLowerCase().includes(termo));
  }

  /** Mensagens de uma conversa (marca as recebidas como lidas). */
  async mensagens(tenantId: string, telefone: string) {
    const db = forTenant(this.d.prisma, tenantId);
    await db.mensagemWhatsapp.updateMany({ where: { tenantId, telefone, deMim: false, lidaEm: null }, data: { lidaEm: new Date() } });
    const lista = await db.mensagemWhatsapp.findMany({ where: { tenantId, telefone }, orderBy: { enviadaEm: 'desc' }, take: 300, include: { autor: { select: { nome: true } } } });
    return lista.reverse();
  }

  /** Resposta da equipe pelo painel: sai pelo número da empresa e fica na conversa. */
  async enviar(tenantId: string, telefone: string, texto: string, autorId: string) {
    const evo = await this.d.evolution(tenantId);
    if (!evo) throw new BusinessRuleError('O WhatsApp da empresa não está ativo com a Evolution. Veja em Configurações → Integrações → WhatsApp.', 'WHATSAPP_NAO_CONFIGURADO');
    let id: string | null;
    try {
      if ((await evo.estado()) !== 'conectado') throw new BusinessRuleError('O número de WhatsApp está desconectado. Conecte pelo QR Code em Configurações → Integrações → WhatsApp.', 'WHATSAPP_DESCONECTADO');
      ({ id } = await evo.enviarTexto(telefone, texto));
    } catch (err) {
      if (err instanceof EvolutionError) throw new ExternalServiceError(`O WhatsApp não enviou: ${err.message}`, 'WHATSAPP_INDISPONIVEL');
      throw err;
    }
    return this.registrar(tenantId, { waId: id ?? `painel-${Date.now()}-${Math.random().toString(36).slice(2, 8)}`, telefone, deMim: true, nome: null, texto, tipo: 'texto', enviadaEm: new Date() }, autorId);
  }
}
