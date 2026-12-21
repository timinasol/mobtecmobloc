import { telefoneWhatsapp } from '@mobloc/shared';

/**
 * Cliente mínimo da Evolution API v2 (WhatsApp por QR Code), instalada na própria VPS.
 * Endpoints conforme a referência oficial (doc.evolution-api.com/v2/api-reference):
 *   POST   /instance/create                 { instanceName, integration: 'WHATSAPP-BAILEYS', qrcode }
 *   GET    /instance/connect/{instance}     → { code, pairingCode, count } (QR para escanear)
 *   GET    /instance/fetchInstances?instanceName= → [{ name, ownerJid, profileName, connectionStatus }] (o que está salvo no banco)
 *   GET    /instance/connectionState/{instance} → { instance: { state: 'open' | 'connecting' | 'close' } } (estado ao vivo)
 *   DELETE /instance/logout/{instance}
 *   POST   /message/sendText/{instance}     { number, text } → { key: { id } }
 *   POST   /webhook/set/{instance}          { webhook: { enabled, url, headers, byEvents, base64, events } }
 * Conferido no código da v2.3.8 (src/api/routes/instance.router.ts, controllers/instance.controller.ts,
 * integrations/event/webhook/*). O `connectionStatus` do fetchInstances é o valor gravado no banco e pode
 * ficar desatualizado (ex.: sessão caiu e a Evolution ficou tentando reconectar); por isso o estado vem do
 * connectionState, que lê a conexão viva.
 * Autenticação pelo header `apikey` (AUTHENTICATION_API_KEY do servidor da Evolution).
 */
export interface EvolutionConfig {
  baseUrl: string;
  apiKey: string;
  instancia: string;
  fetchImpl?: typeof fetch;
  timeoutMs?: number;
}

export type EstadoWhatsapp = 'conectado' | 'conectando' | 'desconectado' | 'sem_instancia';

export class EvolutionError extends Error {
  constructor(
    message: string,
    readonly status?: number,
  ) {
    super(message);
  }
}

export class EvolutionClient {
  private readonly http: typeof fetch;
  private readonly base: string;

  constructor(private readonly cfg: EvolutionConfig) {
    this.http = cfg.fetchImpl ?? fetch;
    this.base = cfg.baseUrl.replace(/\/+$/, '');
  }

  private async req<T>(method: string, caminho: string, body?: unknown): Promise<T> {
    let res: Response;
    try {
      res = await this.http(`${this.base}${caminho}`, {
        method,
        headers: { apikey: this.cfg.apiKey, ...(body ? { 'Content-Type': 'application/json' } : {}) },
        body: body ? JSON.stringify(body) : undefined,
        signal: AbortSignal.timeout(this.cfg.timeoutMs ?? 15_000),
      });
    } catch {
      throw new EvolutionError('Não foi possível falar com o servidor do WhatsApp (Evolution). Confira se ele está rodando.');
    }
    const corpo = (await res.json().catch(() => ({}))) as T;
    if (!res.ok) throw new EvolutionError(`A Evolution respondeu HTTP ${res.status}`, res.status);
    return corpo;
  }

  get instancia(): string {
    return this.cfg.instancia;
  }

  private get inst() {
    return encodeURIComponent(this.cfg.instancia);
  }

  /**
   * Estado real do número. A existência (e a chave global) é conferida pelo fetchInstances — o connectionState
   * responde 404 para instância inexistente antes de checar a chave, o que esconderia uma chave errada — e o
   * estado vem do connectionState (conexão viva), não do `connectionStatus` salvo no banco da Evolution.
   */
  async estado(): Promise<EstadoWhatsapp> {
    return (await this.info()).estado;
  }

  /** Estado + número e nome do WhatsApp conectado (para a equipe conferir com o celular). */
  async info(): Promise<{ estado: EstadoWhatsapp; numero: string | null; nome: string | null }> {
    let salva: { name?: string; ownerJid?: string | null; profileName?: string | null } | undefined;
    try {
      const r = await this.req<Array<{ name?: string; ownerJid?: string | null; profileName?: string | null }>>('GET', `/instance/fetchInstances?instanceName=${this.inst}`);
      salva = Array.isArray(r) ? r.find((x) => x.name === this.cfg.instancia) : undefined;
    } catch (err) {
      if (err instanceof EvolutionError && err.status === 404) return { estado: 'sem_instancia', numero: null, nome: null };
      throw err;
    }
    if (!salva) return { estado: 'sem_instancia', numero: null, nome: null };
    let vivo: string | undefined;
    try {
      const c = await this.req<{ instance?: { state?: string } }>('GET', `/instance/connectionState/${this.inst}`);
      vivo = c?.instance?.state;
    } catch (err) {
      if (!(err instanceof EvolutionError && err.status === 404)) throw err;
    }
    const estado: EstadoWhatsapp = vivo === 'open' ? 'conectado' : vivo === 'connecting' ? 'conectando' : 'desconectado';
    const numero = estado === 'conectado' && salva.ownerJid ? salva.ownerJid.split('@')[0]!.replace(/\D/g, '') || null : null;
    return { estado, numero, nome: estado === 'conectado' ? (salva.profileName ?? null) : null };
  }

  /**
   * Manda a Evolution avisar a API a cada mensagem (recebida ou enviada) e mudança de conexão.
   * `headers` vai em toda chamada do webhook (usado para autenticar a Evolution na API).
   */
  async configurarWebhook(url: string, headers: Record<string, string>): Promise<void> {
    await this.req('POST', `/webhook/set/${this.inst}`, {
      webhook: { enabled: true, url, headers, byEvents: false, base64: false, events: ['MESSAGES_UPSERT', 'SEND_MESSAGE', 'CONNECTION_UPDATE'] },
    });
  }

  /** Cria a instância se preciso e devolve o QR Code para conectar o número (ou o estado, se já conectado). */
  async conectar(): Promise<{ estado: EstadoWhatsapp; qrCodigo: string | null; qrImagem: string | null; codigoPareamento: string | null }> {
    if ((await this.estado()) === 'sem_instancia') {
      await this.req('POST', '/instance/create', { instanceName: this.cfg.instancia, integration: 'WHATSAPP-BAILEYS', qrcode: true, groupsIgnore: true });
    }
    type RespostaQr = { code?: string; base64?: string; pairingCode?: string | null; qrcode?: { code?: string; base64?: string; pairingCode?: string | null } };
    let r: RespostaQr;
    try {
      r = await this.req<RespostaQr>('GET', `/instance/connect/${this.inst}`);
    } catch (err) {
      // 400 "instance does not exist": está no banco da Evolution mas não carregada (ex.: após reiniciar sem sessão).
      if (!(err instanceof EvolutionError && err.status === 400)) throw err;
      await this.req('DELETE', `/instance/delete/${this.inst}`).catch(() => undefined);
      await this.req('POST', '/instance/create', { instanceName: this.cfg.instancia, integration: 'WHATSAPP-BAILEYS', qrcode: true, groupsIgnore: true });
      r = await this.req<RespostaQr>('GET', `/instance/connect/${this.inst}`);
    }
    const qr = r.qrcode ?? r;
    const estado = await this.estado();
    if (estado === 'conectado') return { estado, qrCodigo: null, qrImagem: null, codigoPareamento: null };
    return { estado, qrCodigo: qr.code ?? null, qrImagem: qr.base64 ?? null, codigoPareamento: qr.pairingCode ?? null };
  }

  async desconectar(): Promise<void> {
    try {
      await this.req('DELETE', `/instance/logout/${this.inst}`);
    } catch (err) {
      // 400 = já desconectada; 404 = instância não existe.
      if (!(err instanceof EvolutionError && (err.status === 400 || err.status === 404))) throw err;
    }
  }

  /** Envia texto; devolve o id da mensagem no WhatsApp (para não duplicar quando o webhook avisar o envio). */
  async enviarTexto(telefone: string, texto: string): Promise<{ id: string | null }> {
    const r = await this.req<{ key?: { id?: string } }>('POST', `/message/sendText/${this.inst}`, { number: telefoneWhatsapp(telefone), text: texto });
    return { id: r?.key?.id ?? null };
  }
}
