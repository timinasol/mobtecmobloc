import type { FastifyBaseLogger } from 'fastify';
import { lerTerminaisMaquininha, type ParcelamentoCielo, type ProvedorId, type TerminalMaquininha } from '@mobloc/shared';
import type { Env } from '@/config/env';
import { TraccarTrackerService, TrackerService, type CommandResult, type TrackerDevice, type VehicleTelemetry } from '@/integrations/tracker';
import { PagarmeGateway, type PaymentGateway } from '@/integrations/payment';
import { ClicksignProvider, type AutenticacaoAssinatura, type SignatureProvider } from '@/integrations/signature';
import { CieloSmartClient } from '@/integrations/maquininha/cielo.client';
import { CieloLinkClient, type MeioCieloLink } from '@/integrations/cielo-link/cielo-link.client';
import { EvolutionClient, realTransports, type NotificationTransports } from '@/integrations/notification';
import type { IntegracaoSalva, IntegracoesService } from './service';

export const CLICKSIGN_URL = { producao: 'https://app.clicksign.com/api/v3', sandbox: 'https://sandbox.clicksign.com/api/v3' } as const;

export interface PadroesIntegracao {
  tracker: TrackerService;
  payment: PaymentGateway;
  signature: SignatureProvider | null;
  transports: NotificationTransports;
}

export interface MaquininhaDaEmpresa {
  client: CieloSmartClient;
  sandbox: boolean;
  terminais: TerminalMaquininha[];
  parcelamento: ParcelamentoCielo;
}

export interface CartaoOnlineDaEmpresa {
  client: CieloLinkClient;
  parcelasMax: number;
  meios: MeioCieloLink[];
}

export interface AssinaturaDaEmpresa {
  provider: SignatureProvider | null;
  autenticacao: AutenticacaoAssinatura;
  prazoDias: number;
}

/**
 * Escolhe, por empresa, o adaptador de cada integração: o configurado no painel (Configurações → Integrações)
 * ou, sem configuração ativa, o padrão do servidor (.env). Os adaptadores montados ficam em cache e são
 * refeitos quando a configuração muda (versão = updatedAt).
 */
export class IntegracoesRuntime {
  private readonly instancias = new Map<string, { versao: number; valor: unknown }>();

  constructor(
    readonly service: IntegracoesService,
    readonly padroes: PadroesIntegracao,
    private readonly env: Env,
    private readonly log: FastifyBaseLogger,
    /** Testes injetam um fetch falso. */
    readonly fetchImpl?: typeof fetch,
  ) {}

  private memo<T>(tenantId: string, i: IntegracaoSalva, criar: () => T): T {
    const k = `${tenantId}:${i.provedor}`;
    const c = this.instancias.get(k);
    if (c && c.versao === i.versao) return c.valor as T;
    const valor = criar();
    this.instancias.set(k, { versao: i.versao, valor });
    return valor;
  }

  // ─── Fábricas a partir dos valores salvos (também usadas pelo "Testar conexão") ───

  criarTraccar(v: Record<string, string>) {
    return new TraccarTrackerService({
      baseUrl: v.baseUrl!,
      token: v.token || undefined,
      user: v.usuario || undefined,
      password: v.senha || undefined,
      timeoutMs: this.env.TRACKER_TIMEOUT_MS,
      retries: this.env.TRACKER_RETRIES,
      fetchImpl: this.fetchImpl,
    });
  }

  criarPagarme(v: Record<string, string>) {
    return new PagarmeGateway({
      baseUrl: this.env.PAGARME_BASE_URL,
      secretKey: v.secretKey!,
      webhookUser: v.webhookUsuario || undefined,
      webhookPassword: v.webhookSenha || undefined,
      timeoutMs: this.env.PAGARME_TIMEOUT_MS,
      fetchImpl: this.fetchImpl,
    });
  }

  criarClicksign(v: Record<string, string>) {
    return new ClicksignProvider({
      baseUrl: v.ambiente === 'sandbox' ? CLICKSIGN_URL.sandbox : CLICKSIGN_URL.producao,
      accessToken: v.accessToken!,
      webhookSecret: v.webhookSecret || undefined,
      timeoutMs: this.env.CLICKSIGN_TIMEOUT_MS,
      fetchImpl: this.fetchImpl,
    });
  }

  criarCielo(v: Record<string, string>) {
    return new CieloSmartClient({
      ambiente: v.ambiente === 'sandbox' ? 'sandbox' : 'producao',
      clientId: v.clientId!,
      accessToken: v.accessToken!,
      merchantId: v.merchantId!,
      fetchImpl: this.fetchImpl,
    });
  }

  criarCieloLink(v: Record<string, string>) {
    return new CieloLinkClient({ clientId: v.clientId!, clientSecret: v.clientSecret!, fetchImpl: this.fetchImpl });
  }

  // ─── Por empresa ───

  /** Cartão de crédito/débito no app pelo Link de Pagamento Cielo (só pelo painel). `null` = não configurado. */
  async cartaoOnline(tenantId: string): Promise<CartaoOnlineDaEmpresa | null> {
    const i = await this.service.ativa(tenantId, 'cielo_link');
    if (!i) return null;
    const parcelas = Number.parseInt(i.valores.parcelasMax ?? '1', 10);
    const meios: MeioCieloLink[] = i.valores.meios === 'credito' ? ['CreditCard'] : i.valores.meios === 'debito' ? ['DebitCard'] : ['CreditCard', 'DebitCard'];
    return { client: this.memo(tenantId, i, () => this.criarCieloLink(i.valores)), parcelasMax: Number.isFinite(parcelas) ? Math.min(Math.max(parcelas, 1), 12) : 1, meios };
  }

  /** Maquininha Cielo Smart da empresa (só pelo painel; sem .env). `null` = não configurada. */
  async maquininha(tenantId: string): Promise<MaquininhaDaEmpresa | null> {
    const i = await this.service.ativa(tenantId, 'cielo');
    if (!i) return null;
    return {
      client: this.memo(tenantId, i, () => this.criarCielo(i.valores)),
      sandbox: i.valores.ambiente === 'sandbox',
      terminais: lerTerminaisMaquininha(i.valores.terminais),
      parcelamento: i.valores.parcelamento === 'adm' ? 'adm' : 'loja',
    };
  }

  async tracker(tenantId: string): Promise<TrackerService> {
    const i = await this.service.ativa(tenantId, 'traccar');
    return i ? this.memo(tenantId, i, () => this.criarTraccar(i.valores)) : this.padroes.tracker;
  }

  /** Versão síncrona para serviços montados por requisição: resolve a empresa a cada chamada. */
  trackerDo(tenantId: string): TrackerService {
    return new TrackerDaEmpresa(this, tenantId);
  }

  async pagamento(tenantId: string): Promise<PaymentGateway> {
    const i = await this.service.ativa(tenantId, 'pagarme');
    return i ? this.memo(tenantId, i, () => this.criarPagarme(i.valores)) : this.padroes.payment;
  }

  /**
   * Configuração pública do pagamento da empresa. `pagamentoOnline` é falso quando, em produção, só existe o
   * gateway simulado: o app então não oferece PIX/cartão/boleto (seriam cobranças de mentira) e orienta a pagar na loja.
   */
  async pagarmePublicKey(tenantId: string): Promise<{ provider: string; publicKey: string | null; pagamentoOnline: boolean }> {
    const i = await this.service.ativa(tenantId, 'pagarme');
    if (i) return { provider: 'pagarme', publicKey: i.valores.publicKey || null, pagamentoOnline: true };
    const provider = this.padroes.payment.provider;
    return { provider, publicKey: this.env.PAGARME_PUBLIC_KEY ?? null, pagamentoOnline: provider !== 'mock' || this.env.NODE_ENV !== 'production' };
  }

  async assinatura(tenantId: string): Promise<AssinaturaDaEmpresa> {
    const i = await this.service.ativa(tenantId, 'clicksign');
    if (!i) return { provider: this.padroes.signature, autenticacao: this.env.CLICKSIGN_AUTH, prazoDias: this.env.CLICKSIGN_PRAZO_DIAS };
    const aut = i.valores.autenticacao;
    return {
      provider: this.memo(tenantId, i, () => this.criarClicksign(i.valores)),
      autenticacao: aut === 'email' || aut === 'sms' || aut === 'whatsapp' || aut === 'navegador' ? aut : 'whatsapp',
      prazoDias: Number(i.valores.prazoDias) || this.env.CLICKSIGN_PRAZO_DIAS,
    };
  }

  /** Chave do WhatsApp: a do painel ou, na Evolution instalada pelo deploy, a EVOLUTION_API_KEY do servidor. */
  tokenWhatsapp(v: Record<string, string>): string | undefined {
    return v.token || (v.provedor === 'evolution' ? this.env.EVOLUTION_API_KEY : undefined);
  }

  /** Cliente da Evolution com valores do formulário/salvos (null se o provedor não for a Evolution). */
  evolution(v: Record<string, string>): EvolutionClient | null {
    if (v.provedor !== 'evolution' || !v.apiUrl) return null;
    return new EvolutionClient({ baseUrl: v.apiUrl, apiKey: this.tokenWhatsapp(v) ?? '', instancia: v.instancia || 'mobloc', fetchImpl: this.fetchImpl });
  }

  /** Evolution da empresa, só com a integração do WhatsApp ativa (null se outro provedor ou desativada). */
  async evolutionDaEmpresa(tenantId: string): Promise<EvolutionClient | null> {
    const w = await this.service.ativa(tenantId, 'whatsapp');
    return w ? this.evolution(w.valores) : null;
  }

  /** Transportes de notificação: WhatsApp e e-mail da empresa, quando configurados; push e o resto do padrão. */
  async transports(tenantId: string): Promise<NotificationTransports> {
    const [wpp, email] = await Promise.all([this.service.ativa(tenantId, 'whatsapp'), this.service.ativa(tenantId, 'email')]);
    if (!wpp && !email) return this.padroes.transports;
    const daEmpresa = realTransports({
      smtpUrl: email?.valores.smtpUrl,
      smtpFrom: email?.valores.remetente,
      whatsappUrl: wpp?.valores.apiUrl,
      whatsappToken: wpp ? this.tokenWhatsapp(wpp.valores) : undefined,
      whatsappProvedor: wpp?.valores.provedor === 'evolution' ? 'evolution' : 'generico',
      whatsappInstancia: wpp?.valores.instancia,
      log: this.log,
      fetchImpl: this.fetchImpl,
    });
    return {
      push: this.padroes.transports.push,
      email: email ? daEmpresa.email : this.padroes.transports.email,
      whatsapp: wpp ? daEmpresa.whatsapp : this.padroes.transports.whatsapp,
    };
  }

  // ─── Webhooks que chegam sem empresa identificada ───

  /** Valida e lê o webhook da Pagar.me com o adaptador cuja autenticação confere (o do .env ou o de uma empresa). */
  async webhookPagamento(headers: Record<string, string | string[] | undefined>, body: unknown) {
    if (this.padroes.payment.validarWebhook(headers)) return { valido: true, evento: this.padroes.payment.normalizarWebhook(body) };
    for (const i of await this.service.ativasDeTodos('pagarme')) {
      const g = this.criarPagarme(i.valores);
      if (g.validarWebhook(headers)) return { valido: true, evento: g.normalizarWebhook(body) };
    }
    return { valido: false, evento: null };
  }

  /** Provedor cuja assinatura HMAC confere com o webhook recebido (o do .env ou o de alguma empresa). */
  async assinaturaDoWebhook(raw: string, headers: Record<string, string | string[] | undefined>): Promise<SignatureProvider | null> {
    if (this.padroes.signature?.validarWebhook(raw, headers)) return this.padroes.signature;
    for (const i of await this.service.ativasDeTodos('clicksign')) {
      const p = this.criarClicksign(i.valores);
      if (p.validarWebhook(raw, headers)) return p;
    }
    return null;
  }

  /** Há configuração ativa no painel para o provedor? (rotas de status/diagnóstico) */
  async ativoNoPainel(tenantId: string, provedor: ProvedorId) {
    return !!(await this.service.ativa(tenantId, provedor));
  }
}

/** TrackerService ligado a uma empresa: cada chamada usa o Traccar dela (ou o padrão). */
class TrackerDaEmpresa extends TrackerService {
  readonly provider = 'empresa';
  constructor(
    private readonly rt: IntegracoesRuntime,
    private readonly tenantId: string,
  ) {
    super();
  }
  async getVehicleTelemetry(imei: string): Promise<VehicleTelemetry> {
    return (await this.rt.tracker(this.tenantId)).getVehicleTelemetry(imei);
  }
  async sendBlockCommand(imei: string, block: boolean): Promise<CommandResult> {
    return (await this.rt.tracker(this.tenantId)).sendBlockCommand(imei, block);
  }
  async resolveDeviceId(imei: string): Promise<number | null> {
    return (await this.rt.tracker(this.tenantId)).resolveDeviceId(imei);
  }
  async listDevices(): Promise<TrackerDevice[]> {
    return (await this.rt.tracker(this.tenantId)).listDevices();
  }
  normalizeWebhookPayload(body: unknown): VehicleTelemetry[] {
    return this.rt.padroes.tracker.normalizeWebhookPayload(body);
  }
}
