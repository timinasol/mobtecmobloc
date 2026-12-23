import type { PrismaClient, TipoContrato } from '@prisma/client';
import { formatarBRL, formatarCpf, lerConfiguracoesTenant, renderizarTemplate, rotuloDuracaoPlano, rotuloMotoCliente, statusAposAssinatura } from '@mobloc/shared';
import { BusinessRuleError, ConflictError, ExternalServiceError, NotFoundError, ValidationError } from '@/lib/errors';
import type { FastifyBaseLogger } from 'fastify';
import type { AutenticacaoAssinatura, EventoAssinatura, SignatarioInput, SignatureProvider } from '@/integrations/signature';
import type { NotificationService } from '@/integrations/notification';
import { forTenant } from '@/lib/prisma';
import { decodeBase64Image, sha256 } from '@/lib/crypto';
import { gerarStorageKey } from '@/lib/storage-keys';
import type { StorageService } from '@/integrations/storage';
import { registrarAuditoria, type AuditContext } from '@/modules/audit/audit.service';
import { gerarPdfContrato } from './pdf';
import { TEMPLATE_ADITIVO_PADRAO, TEMPLATE_CONTRATO_PADRAO, TEMPLATE_CONTRATO_PADRAO_ANTERIOR } from './template-padrao';
import type { EventBus } from '@/lib/events';
import { avisarEquipe } from '@/modules/alertas/equipe';

const cnpjFormatado = (c: string) => c.replace(/^(\d{2})(\d{3})(\d{3})(\d{4})(\d{2})$/, '$1.$2.$3/$4-$5');
const dataCurta = (d: Date) => d.toLocaleDateString('pt-BR', { timeZone: 'UTC' });
const telefoneBR = (t: string) => {
  const d = t.replace(/\D/g, '').replace(/^55(?=\d{10,11}$)/, '');
  return d.length === 11 ? `(${d.slice(0, 2)}) ${d.slice(2, 7)}-${d.slice(7)}` : d.length === 10 ? `(${d.slice(0, 2)}) ${d.slice(2, 6)}-${d.slice(6)}` : t;
};

/** Modalidade da cláusula 2.1 a partir do plano. */
export function modalidadeDoPlano(p: { duracaoDias: number; duracaoHoras: number | null }): string {
  if (p.duracaoHoras && p.duracaoHoras > 0) return 'Por hora';
  if (p.duracaoDias <= 1) return 'Diária';
  if (p.duracaoDias === 7) return 'Semanal';
  if (p.duracaoDias === 15) return 'Quinzenal';
  if (p.duracaoDias >= 28 && p.duracaoDias <= 31) return 'Mensal';
  return `Personalizada (${p.duracaoDias} dias)`;
}

/** Variáveis de empresa vindas de Configurações → Contrato (com o nome/CNPJ da empresa quando vazias). */
export function variaveisEmpresa(tenant: { nome: string; cnpj: string; configuracoes: unknown }, dataExtenso = '') {
  const cfg = lerConfiguracoesTenant(tenant.configuracoes);
  const razaoSocial = cfg.contratoRazaoSocial || tenant.nome;
  const cnpj = cnpjFormatado(tenant.cnpj);
  return {
    empresa: {
      nome: tenant.nome,
      razaoSocial,
      cnpj,
      qualificacao: `**${razaoSocial.toUpperCase()}**, empresa de direito privado${cfg.contratoEndereco ? `, situada na ${cfg.contratoEndereco}` : ''}, inscrita no CNPJ nº ${cnpj}, neste ato representada conforme seu contrato social.`,
      foro: cfg.contratoCidade ? `da Comarca de ${cfg.contratoCidade}` : 'da comarca da sede da LOCADORA',
      localData: `${cfg.contratoCidade ? `${cfg.contratoCidade}, ` : ''}${dataExtenso}.`,
      contato: cfg.contratoContato || 'pelos canais de atendimento do aplicativo',
    },
    contrato: {
      valorReposicao: formatarBRL(cfg.contratoValorReposicaoCentavos),
      clausulaRoubo: cfg.contratoLimiteRoubo ? ` Em caso de roubo, comprovado por boletim de ocorrência, a responsabilidade do(a) **LOCATÁRIO(A)** ficará limitada a ${cfg.contratoLimiteRoubo}.` : '',
    },
  };
}

const dataBR = (d: Date) => d.toLocaleString('pt-BR', { timeZone: 'America/Sao_Paulo', dateStyle: 'short', timeStyle: 'short' });

export interface AssinaturaInput {
  assinaturaBase64: string;
  selfieBase64?: string;
  lat?: number;
  lng?: number;
  dispositivo?: string;
  ip: string | null;
  userAgent: string | null;
}

export interface AssinaturaExternaOpts {
  provider: SignatureProvider | null;
  autenticacao: AutenticacaoAssinatura;
  prazoDias: number;
  notifier?: NotificationService;
  /** Com notifier, avisa a equipe no sino do painel quando o cliente assina. */
  events?: EventBus;
  log?: FastifyBaseLogger;
  /** Provedor por empresa (Configurações → Integrações). Sem isso, vale `provider` (do .env). */
  porEmpresa?: (tenantId: string) => Promise<{ provider: SignatureProvider | null; autenticacao: AutenticacaoAssinatura; prazoDias: number }>;
}

export class ContratoService {
  constructor(
    private readonly prisma: PrismaClient,
    private readonly storage: StorageService,
    private readonly externo: AssinaturaExternaOpts = { provider: null, autenticacao: 'email', prazoDias: 7 },
  ) {}

  /** Provedor de assinatura valendo para a empresa. */
  async assinaturaDe(tenantId: string) {
    if (this.externo.porEmpresa) return this.externo.porEmpresa(tenantId);
    return { provider: this.externo.provider, autenticacao: this.externo.autenticacao, prazoDias: this.externo.prazoDias };
  }

  /** Template ativo mais recente do tipo; cria a versão 1 a partir do padrão se não houver. */
  async templateAtivo(tenantId: string, tipo: TipoContrato) {
    const db = forTenant(this.prisma, tenantId);
    const t = await db.contratoTemplate.findFirst({ where: { tenantId, tipo, ativo: true }, orderBy: { versao: 'desc' } });
    // Quem nunca mexeu no modelo antigo passa a usar a minuta revisada (nova versão; contratos já gerados não mudam).
    if (t && tipo === 'CONTRATO' && t.conteudo.trim() === TEMPLATE_CONTRATO_PADRAO_ANTERIOR.trim()) {
      return db.$transaction(async (tx) => {
        await tx.contratoTemplate.updateMany({ where: { tenantId, tipo }, data: { ativo: false } });
        const novo = await tx.contratoTemplate.create({ data: { tenantId, tipo, versao: t.versao + 1, nome: 'Contrato EMUI (minuta revisada)', conteudo: TEMPLATE_CONTRATO_PADRAO, ativo: true } });
        await registrarAuditoria(tx, { tenantId, usuarioId: null }, { acao: 'TEMPLATE_CONTRATO_VERSIONADO', entidade: 'ContratoTemplate', entidadeId: novo.id, depois: { tipo, versao: novo.versao, origem: 'modelo padrão atualizado' } });
        return novo;
      });
    }
    if (t) return t;
    return db.contratoTemplate.create({ data: { tenantId, tipo, versao: 1, nome: tipo === 'CONTRATO' ? 'Contrato EMUI (minuta revisada)' : 'Aditivo padrão', conteudo: tipo === 'CONTRATO' ? TEMPLATE_CONTRATO_PADRAO : TEMPLATE_ADITIVO_PADRAO } });
  }

  /** Nova versão de template (as anteriores ficam inativas, contratos antigos mantêm a versão usada). */
  async novaVersaoTemplate(tenantId: string, input: { nome: string; tipo: TipoContrato; conteudo: string }, audit: AuditContext) {
    const db = forTenant(this.prisma, tenantId);
    // Valida o template com dados fictícios para evitar variáveis inexistentes.
    try {
      renderizarTemplate(input.conteudo, this.varsExemplo());
    } catch (err) {
      throw new ValidationError((err as Error).message, undefined, 'TEMPLATE_INVALIDO');
    }
    return db.$transaction(async (tx) => {
      const ultima = await tx.contratoTemplate.findFirst({ where: { tenantId, tipo: input.tipo }, orderBy: { versao: 'desc' } });
      await tx.contratoTemplate.updateMany({ where: { tenantId, tipo: input.tipo }, data: { ativo: false } });
      const t = await tx.contratoTemplate.create({ data: { tenantId, ...input, versao: (ultima?.versao ?? 0) + 1, ativo: true } });
      await registrarAuditoria(tx, audit, { acao: 'TEMPLATE_CONTRATO_VERSIONADO', entidade: 'ContratoTemplate', entidadeId: t.id, depois: { tipo: t.tipo, versao: t.versao } });
      return t;
    });
  }

  private varsExemplo() {
    const e = variaveisEmpresa({ nome: 'Empresa', cnpj: '00000000000100', configuracoes: { contratoLimiteRoubo: 'x' } });
    return {
      empresa: e.empresa,
      contrato: { ...e.contrato, tabelaPlanos: '| x | x |' },
      cliente: { nome: 'Fulano', cpf: '000.000.000-00', endereco: 'Rua X, 1', bairro: 'x', cep: 'x', cidade: 'x', nascimento: 'x', email: 'x', whatsapp: 'x' },
      moto: { nome: 'X', chassi: 'X', numeroMotor: 'X', marca: 'X', modelo: 'X', cor: 'X', ano: 2025 },
      plano: { nome: 'X', duracaoDias: 7, duracao: '7 dias' },
      locacao: { numero: 'x', modalidade: 'x', valor: 'R$ 1,00', caucao: 'R$ 1,00', dataInicio: 'x', dataFim: 'x', localRetirada: 'x', observacoes: 'x' },
      data: { hoje: 'x', extenso: 'x' },
    };
  }

  /** Gera o contrato (ou aditivo de renovação) de uma locação: renderiza, gera PDF, grava no storage com hash. */
  async gerarParaLocacao(tenantId: string, locacaoId: string) {
    const db = forTenant(this.prisma, tenantId);
    const loc = await db.locacao.findFirst({
      where: { id: locacaoId, tenantId },
      include: { cliente: { include: { clienteProfile: true } }, moto: { include: { pontoRetirada: true } }, plano: true, tenant: true, contratos: { where: { status: { not: 'CANCELADO' } } } },
    });
    if (!loc) throw new NotFoundError('Locação');
    if (loc.contratos.length) return loc.contratos[0]!;
    const tipo: TipoContrato = loc.locacaoOrigemId ? 'ADITIVO' : 'CONTRATO';
    const template = await this.templateAtivo(tenantId, tipo);
    const p = loc.cliente.clienteProfile;
    const ni = 'não informado';
    const rua = p?.logradouro ? `${p.logradouro}, ${p.numero ?? 's/n'}${p.complemento ? ' ' + p.complemento : ''}` : ni;
    const endereco = p?.logradouro ? `${rua} — ${p.bairro}, ${p.cidade}/${p.uf}, CEP ${p.cep}` : 'endereço não informado';
    const planos = await db.plano.findMany({ where: { tenantId, ativo: true, deletedAt: null }, orderBy: [{ duracaoHoras: 'asc' }, { duracaoDias: 'asc' }] });
    const hoje = new Date();
    const extenso = hoje.toLocaleDateString('pt-BR', { timeZone: 'America/Sao_Paulo', day: 'numeric', month: 'long', year: 'numeric' });
    const emp = variaveisEmpresa(loc.tenant, extenso);
    const ponto = loc.moto.pontoRetirada;
    const conteudo = renderizarTemplate(template.conteudo, {
      empresa: emp.empresa,
      contrato: {
        ...emp.contrato,
        tabelaPlanos: planos.map((pl) => `| ${pl.nome} (${rotuloDuracaoPlano(pl)}) | ${formatarBRL(pl.valorCentavos)}${pl.caucaoCentavos ? ` + caução ${formatarBRL(pl.caucaoCentavos)}` : ''} |`).join('\n') || '| Tabela | conforme informado na contratação |',
      },
      cliente: {
        nome: loc.cliente.nome,
        cpf: loc.cliente.cpf ? formatarCpf(loc.cliente.cpf) : ni,
        endereco: tipo === 'CONTRATO' && template.conteudo.includes('{{cliente.bairro}}') ? rua : endereco,
        bairro: p?.bairro || ni,
        cep: p?.cep || ni,
        cidade: p?.cidade ? `${p.cidade}${p.uf ? ' / ' + p.uf : ''}` : ni,
        nascimento: p?.dataNascimento ? dataCurta(p.dataNascimento) : ni,
        email: loc.cliente.email || ni,
        whatsapp: loc.cliente.telefone ? telefoneBR(loc.cliente.telefone) : ni,
      },
      moto: { nome: loc.moto.nome, chassi: loc.moto.chassi, numeroMotor: loc.moto.numeroMotor ?? ni, marca: loc.moto.marca || 'não informada', modelo: loc.moto.modelo || ni, cor: loc.moto.cor || 'não informada', ano: loc.moto.ano },
      plano: { nome: loc.plano.nome, duracaoDias: loc.plano.duracaoDias, duracao: rotuloDuracaoPlano(loc.plano) },
      locacao: {
        numero: loc.id.slice(-8).toUpperCase(),
        modalidade: modalidadeDoPlano(loc.plano),
        valor: formatarBRL(loc.valorCentavos),
        caucao: loc.caucaoCentavos ? formatarBRL(loc.caucaoCentavos) : 'Não exigida',
        dataInicio: dataBR(loc.dataInicio),
        dataFim: dataBR(loc.dataFim),
        localRetirada: ponto ? `${ponto.nome} — ${ponto.endereco}` : 'Ponto de locação combinado com a LOCADORA',
        observacoes: loc.observacoes?.trim() || 'Nenhuma',
      },
      data: { hoje: dataBR(hoje), extenso },
    });
    const pdf = await gerarPdfContrato(tipo === 'CONTRATO' ? 'Contrato de locação' : 'Aditivo de renovação', conteudo);
    const key = gerarStorageKey(tenantId, 'contratos', 'application/pdf');
    await this.storage.put(key, pdf, 'application/pdf');
    const assinatura = await this.assinaturaDe(tenantId);
    const contrato = await db.contrato.create({
      data: { tenantId, locacaoId, templateId: template.id, tipo, conteudoRenderizado: conteudo, pdfKey: key, hashSha256: sha256(pdf), provedorAssinatura: assinatura.provider ? 'CLICKSIGN' : 'INTERNO' },
    });
    if (!assinatura.provider) return contrato;
    return this.enviarParaProvedor(tenantId, contrato.id, pdf, assinatura as typeof assinatura & { provider: SignatureProvider }, {
      nome: loc.cliente.nome,
      email: loc.cliente.email,
      cpf: loc.cliente.cpf,
      telefone: loc.cliente.telefone,
      dataNascimento: p?.dataNascimento ?? null,
    }, `${tipo === 'CONTRATO' ? 'Contrato de locação' : 'Aditivo de renovação'} — ${loc.cliente.nome} — ${rotuloMotoCliente(loc.moto.cor)}`);
  }

  /** Cria o envelope na Clicksign (documento + signatário + requisitos), ativa e notifica o cliente. */
  private async enviarParaProvedor(
    tenantId: string,
    contratoId: string,
    pdf: Buffer,
    assinatura: { provider: SignatureProvider; autenticacao: AutenticacaoAssinatura; prazoDias: number },
    signatario: SignatarioInput,
    nome: string,
  ) {
    const db = forTenant(this.prisma, tenantId);
    const provider = assinatura.provider;
    try {
      const env = await provider.enviarEnvelope({
        referencia: contratoId,
        nome,
        pdf,
        nomeArquivo: `${contratoId}.pdf`,
        signatario,
        autenticacao: assinatura.autenticacao,
        prazo: new Date(Date.now() + assinatura.prazoDias * 86_400_000),
      });
      const c = await db.contrato.update({
        where: { id: contratoId, tenantId },
        data: { envelopeId: env.envelopeId, documentoExternoId: env.documentoId, signatarioExternoId: env.signatarioId, statusExterno: env.status },
      });
      await db.auditLog.create({ data: { tenantId, acao: 'CONTRATO_ENVIADO_ASSINATURA', entidade: 'Contrato', entidadeId: contratoId, depois: { provedor: provider.provider, envelopeId: env.envelopeId } } });
      return c;
    } catch (err) {
      this.externo.log?.error({ err, contratoId }, 'Falha ao enviar contrato para o provedor de assinatura');
      await db.contrato.update({ where: { id: contratoId, tenantId }, data: { statusExterno: 'erro_envio' } });
      throw new ExternalServiceError(`Não foi possível enviar o contrato para assinatura: ${(err as Error).message}`, 'ASSINATURA_ENVIO_FALHOU');
    }
  }

  /** Reenvia ao cliente o link/token de assinatura (ou reenvia o envelope se o envio inicial falhou). */
  async reenviar(tenantId: string, contratoId: string, restringirCliente?: string) {
    const db = forTenant(this.prisma, tenantId);
    const c = await db.contrato.findFirst({ where: { id: contratoId, tenantId }, include: { locacao: { include: { cliente: { include: { clienteProfile: true } }, moto: true } } } });
    if (!c || (restringirCliente && c.locacao.clienteId !== restringirCliente)) throw new NotFoundError('Contrato');
    if (c.status !== 'PENDENTE') throw new ConflictError(`Contrato está ${c.status}`, 'CONTRATO_NAO_PENDENTE');
    const assinatura = await this.assinaturaDe(tenantId);
    const { provider } = assinatura;
    if (c.provedorAssinatura !== 'CLICKSIGN' || !provider) throw new BusinessRuleError('Este contrato é assinado no próprio app', 'ASSINATURA_INTERNA');
    if (!c.envelopeId) {
      const pdf = await this.storage.get(c.pdfKey);
      const cl = c.locacao.cliente;
      return this.enviarParaProvedor(tenantId, c.id, pdf, { ...assinatura, provider }, { nome: cl.nome, email: cl.email, cpf: cl.cpf, telefone: cl.telefone, dataNascimento: cl.clienteProfile?.dataNascimento ?? null }, `Contrato — ${cl.nome} — ${rotuloMotoCliente(c.locacao.moto.cor)}`);
    }
    // Assinatura no app: não há link a reenviar, o cliente assina na tela do contrato.
    if (assinatura.autenticacao === 'navegador') return c;
    await provider.reenviarNotificacao(c.envelopeId);
    return c;
  }

  /**
   * Dados para o cliente assinar dentro do app com o widget da Clicksign (assinatura embutida).
   * `null` quando a empresa não usa a Clicksign no navegador (aí vale o link por WhatsApp/e-mail/SMS ou a assinatura interna).
   */
  async assinaturaEmbutida(tenantId: string, contratoId: string, clienteId: string) {
    const db = forTenant(this.prisma, tenantId);
    let c = await db.contrato.findFirst({ where: { id: contratoId, tenantId, locacao: { clienteId } } });
    if (!c) throw new NotFoundError('Contrato');
    if (c.status !== 'PENDENTE') throw new ConflictError(`Contrato está ${c.status}`, 'CONTRATO_NAO_PENDENTE');
    const assinatura = await this.assinaturaDe(tenantId);
    if (c.provedorAssinatura !== 'CLICKSIGN' || !assinatura.provider || assinatura.autenticacao !== 'navegador') return null;
    // Envio que falhou antes (ou contrato gerado sem envelope): cria agora.
    if (!c.signatarioExternoId) c = await this.reenviar(tenantId, c.id, clienteId);
    const endpoint = assinatura.provider.widgetEndpoint;
    if (!c.signatarioExternoId || !endpoint) return null;
    return { signatarioId: c.signatarioExternoId, endpoint };
  }

  /** Cancela contratos pendentes de uma locação (inclusive o envelope no provedor). */
  async cancelarDaLocacao(tenantId: string, locacaoId: string) {
    const db = forTenant(this.prisma, tenantId);
    const pendentes = await db.contrato.findMany({ where: { locacaoId, tenantId, status: 'PENDENTE' } });
    for (const c of pendentes) {
      const { provider } = await this.assinaturaDe(tenantId);
      if (c.envelopeId && provider) {
        await provider.cancelar(c.envelopeId, c.documentoExternoId).catch((err) => this.externo.log?.warn({ err, envelopeId: c.envelopeId }, 'Falha ao cancelar envelope no provedor'));
      }
      await db.contrato.update({ where: { id: c.id, tenantId }, data: { status: 'CANCELADO', statusExterno: c.envelopeId ? 'canceled' : c.statusExterno } });
    }
  }

  /**
   * Processa o webhook do provedor (idempotente pelo eventId).
   * Envelope finalizado → baixa o PDF assinado (com a trilha de evidências do provedor), guarda no storage
   * com SHA-256, marca ASSINADO e avança a locação (contrato → PENDENTE_VISTORIA; aditivo → ATIVA).
   */
  async processarWebhook(evento: EventoAssinatura): Promise<string> {
    try {
      await this.prisma.eventoGateway.create({ data: { id: evento.eventId, tipo: `assinatura:${evento.nome}`, payload: JSON.parse(JSON.stringify(evento.raw)) } });
    } catch (err) {
      if ((err as { code?: string }).code === 'P2002') return 'DUPLICADO';
      throw err;
    }
    const contrato = await this.prisma.contrato.findFirst({
      where: {
        OR: [
          ...(evento.envelopeId ? [{ envelopeId: evento.envelopeId }] : []),
          ...(evento.documentoId ? [{ documentoExternoId: evento.documentoId }] : []),
          ...(evento.referencia ? [{ id: evento.referencia }] : []),
        ],
      },
      include: { locacao: { select: { id: true, clienteId: true, status: true, statusPagamento: true } } },
    });
    if (!contrato) {
      await this.prisma.eventoGateway.update({ where: { id: evento.eventId }, data: { erro: 'Contrato não encontrado' } });
      return 'IGNORADO';
    }
    const tenantId = contrato.tenantId;
    const db = forTenant(this.prisma, tenantId);
    let resultado = 'SEM_ACAO';

    if (evento.status === 'ASSINADO' && contrato.status === 'PENDENTE') {
      const { provider } = await this.assinaturaDe(tenantId);
      if (!provider || !contrato.envelopeId || !contrato.documentoExternoId) throw new BusinessRuleError('Contrato sem envelope no provedor');
      const assinado = await provider.baixarAssinado(contrato.envelopeId, contrato.documentoExternoId);
      const key = gerarStorageKey(tenantId, 'contratos', 'application/pdf');
      await this.storage.put(key, assinado, 'application/pdf');
      const agora = new Date();
      await db.$transaction(async (tx) => {
        await tx.contrato.update({ where: { id: contrato.id, tenantId }, data: { status: 'ASSINADO', assinadoEm: agora, pdfAssinadoKey: key, hashAssinadoSha256: sha256(assinado), statusExterno: 'closed' } });
        if (contrato.locacao.status === 'PENDENTE_ASSINATURA') {
          await tx.locacao.update({ where: { id: contrato.locacaoId, tenantId }, data: { status: statusAposAssinatura(contrato.tipo, contrato.locacao.statusPagamento) } });
        }
        await registrarAuditoria(tx, { tenantId, usuarioId: null }, { acao: 'CONTRATO_ASSINADO', entidade: 'Contrato', entidadeId: contrato.id, depois: { provedor: 'CLICKSIGN', envelopeId: contrato.envelopeId, hashOriginal: contrato.hashSha256, hashAssinado: sha256(assinado) } });
      });
      await this.externo.notifier?.notificar({ tenantId, userId: contrato.locacao.clienteId, tipo: 'CONTRATO_ASSINADO', titulo: 'Contrato assinado ✅', corpo: contrato.tipo === 'CONTRATO' ? 'Agora é só retirar sua moto no ponto combinado.' : contrato.locacao.statusPagamento === 'PAGO' ? 'Sua renovação está confirmada.' : 'Falta o pagamento: a renovação vale assim que ele for confirmado.', chaveDedupe: `contrato-assinado:${contrato.id}` }).catch(() => undefined);
      await this.avisarEquipeAssinado(tenantId, contrato.id);
      resultado = 'ASSINADO';
    } else if (evento.status === 'ASSINATURA_PARCIAL') {
      await db.contrato.update({ where: { id: contrato.id, tenantId }, data: { statusExterno: 'signed_by_signer' } });
      resultado = 'ASSINATURA_REGISTRADA';
    } else if ((evento.status === 'RECUSADO' || evento.status === 'CANCELADO' || evento.status === 'EXPIRADO') && contrato.status === 'PENDENTE') {
      await db.contrato.update({ where: { id: contrato.id, tenantId }, data: { status: 'CANCELADO', statusExterno: evento.nome, motivoRecusa: evento.motivo ?? null } });
      await db.auditLog.create({ data: { tenantId, acao: `CONTRATO_${evento.status}`, entidade: 'Contrato', entidadeId: contrato.id, depois: { motivo: evento.motivo } } });
      await this.externo.notifier?.notificarEquipe(tenantId, ['ADMIN', 'ATENDIMENTO'], {
        tipo: 'CONTRATO_NAO_ASSINADO',
        titulo: `Contrato ${evento.status.toLowerCase()}`,
        corpo: `O contrato da locação ${contrato.locacaoId} foi ${evento.status.toLowerCase()} na Clicksign${evento.motivo ? `: ${evento.motivo}` : ''}. Gere um novo envio pelo painel.`,
        chaveDedupe: `contrato-${evento.status}:${contrato.id}`,
      }).catch(() => undefined);
      resultado = evento.status;
    }
    await this.prisma.eventoGateway.update({ where: { id: evento.eventId }, data: { processado: true, tenantId } });
    return resultado;
  }

  /**
   * Assinatura eletrônica com evidências: confere a integridade do PDF original (hash),
   * grava assinatura/selfie, gera o PDF final com página de evidências (imutável) e
   * avança a locação (contrato → PENDENTE_VISTORIA; aditivo → ATIVA).
   */
  async assinar(tenantId: string, contratoId: string, userId: string, input: AssinaturaInput) {
    const db = forTenant(this.prisma, tenantId);
    const contrato = await db.contrato.findFirst({ where: { id: contratoId, tenantId }, include: { locacao: { include: { cliente: true } } } });
    if (!contrato || contrato.locacao.clienteId !== userId) throw new NotFoundError('Contrato');
    if (contrato.provedorAssinatura !== 'INTERNO') {
      throw new ConflictError('Este contrato é assinado pela Clicksign: use o link enviado por e-mail/WhatsApp', 'ASSINATURA_EXTERNA');
    }
    if (contrato.status === 'ASSINADO') throw new ConflictError('Contrato já assinado', 'CONTRATO_JA_ASSINADO');
    if (contrato.status === 'CANCELADO') throw new BusinessRuleError('Contrato cancelado', 'CONTRATO_CANCELADO');

    const original = await this.storage.get(contrato.pdfKey);
    if (sha256(original) !== contrato.hashSha256) throw new ConflictError('Integridade do contrato violada (hash divergente)', 'CONTRATO_ADULTERADO');

    const assinatura = decodeBase64Image(input.assinaturaBase64);
    const selfie = input.selfieBase64 ? decodeBase64Image(input.selfieBase64) : null;
    const assinaturaKey = gerarStorageKey(tenantId, 'assinaturas', assinatura.contentType);
    await this.storage.put(assinaturaKey, assinatura.buffer, assinatura.contentType);
    let selfieKey: string | null = null;
    if (selfie) {
      selfieKey = gerarStorageKey(tenantId, 'assinaturas', selfie.contentType);
      await this.storage.put(selfieKey, selfie.buffer, selfie.contentType);
    }
    const assinadoEm = new Date();
    const final = await gerarPdfContrato(contrato.tipo === 'CONTRATO' ? 'Contrato de locação' : 'Aditivo de renovação', contrato.conteudoRenderizado, {
      signatario: contrato.locacao.cliente.nome,
      cpf: contrato.locacao.cliente.cpf ? formatarCpf(contrato.locacao.cliente.cpf) : '-',
      hashDocumentoOriginal: contrato.hashSha256,
      ip: input.ip,
      userAgent: input.userAgent,
      dispositivo: input.dispositivo ?? null,
      lat: input.lat ?? null,
      lng: input.lng ?? null,
      assinadoEm,
      assinaturaPng: assinatura.buffer,
      selfiePng: selfie?.buffer ?? null,
    });
    const finalKey = gerarStorageKey(tenantId, 'contratos', 'application/pdf');
    await this.storage.put(finalKey, final, 'application/pdf');

    const assinado = await db.$transaction(async (tx) => {
      await tx.assinaturaContrato.create({
        data: { contratoId, userId, hashDocumento: contrato.hashSha256, ip: input.ip, userAgent: input.userAgent, dispositivo: input.dispositivo, lat: input.lat, lng: input.lng, assinaturaKey, selfieKey, leituraCompletaEm: assinadoEm, assinadoEm },
      });
      const c = await tx.contrato.update({ where: { id: contratoId, tenantId }, data: { status: 'ASSINADO', assinadoEm, pdfAssinadoKey: finalKey, hashAssinadoSha256: sha256(final) } });
      if (contrato.locacao.status === 'PENDENTE_ASSINATURA') {
        await tx.locacao.update({ where: { id: contrato.locacaoId, tenantId }, data: { status: statusAposAssinatura(contrato.tipo, contrato.locacao.statusPagamento) } });
      }
      await registrarAuditoria(tx, { tenantId, usuarioId: userId, ip: input.ip }, { acao: 'CONTRATO_ASSINADO', entidade: 'Contrato', entidadeId: contratoId, depois: { hash: contrato.hashSha256, hashFinal: c.hashAssinadoSha256, lat: input.lat, lng: input.lng } });
      return c;
    });
    await this.avisarEquipeAssinado(tenantId, contratoId);
    return assinado;
  }

  /** Sino do painel: contrato assinado = moto pronta para a vistoria de entrega (ou renovação a confirmar). */
  private async avisarEquipeAssinado(tenantId: string, contratoId: string) {
    const { notifier, events } = this.externo;
    if (!notifier || !events) return;
    const c = await forTenant(this.prisma, tenantId).contrato.findFirst({
      where: { id: contratoId, tenantId },
      select: { tipo: true, locacao: { select: { id: true, motoId: true, statusPagamento: true, cliente: { select: { nome: true } }, moto: { select: { nome: true, cor: true } } } } },
    });
    if (!c) return;
    const moto = [c.locacao.moto.nome, c.locacao.moto.cor].filter(Boolean).join(' ');
    const proximo = c.tipo === 'ADITIVO'
      ? (c.locacao.statusPagamento === 'PAGO' ? 'Renovação confirmada.' : 'Falta o pagamento para a renovação valer.')
      : c.locacao.statusPagamento === 'PAGO' ? 'Pronto para a vistoria de entrega e liberação da moto.' : 'Falta o pagamento para a vistoria de entrega.';
    await avisarEquipe(this.prisma, { events, notifier }, {
      tenantId,
      tipo: 'CONTRATO_ASSINADO',
      severidade: c.tipo === 'CONTRATO' ? 'ATENCAO' : 'INFO',
      motoId: c.locacao.motoId,
      mensagem: `${c.locacao.cliente.nome} assinou ${c.tipo === 'CONTRATO' ? 'o contrato' : 'o aditivo de renovação'} (${moto}). ${proximo}`,
      dados: { locacaoId: c.locacao.id, contratoId },
      link: `/painel/locacoes/${c.locacao.id}`,
      perfis: c.tipo === 'CONTRATO' ? ['OPERACAO', 'VISTORIADOR', 'ADMIN'] : undefined,
      titulo: 'Contrato assinado',
      chaveDedupe: `contrato-assinado-equipe:${contratoId}`,
    }).catch((err: unknown) => this.externo.log?.warn({ err }, 'Alerta de contrato assinado não criado'));
  }

  async urlPdf(tenantId: string, contratoId: string, restringirCliente?: string) {
    const c = await forTenant(this.prisma, tenantId).contrato.findFirst({ where: { id: contratoId, tenantId }, include: { locacao: { select: { clienteId: true } } } });
    if (!c || (restringirCliente && c.locacao.clienteId !== restringirCliente)) throw new NotFoundError('Contrato');
    return { url: await this.storage.signedUrl(c.pdfAssinadoKey ?? c.pdfKey), assinado: !!c.pdfAssinadoKey, hashSha256: c.hashAssinadoSha256 ?? c.hashSha256 };
  }
}
