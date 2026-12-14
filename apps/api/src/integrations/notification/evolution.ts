import { telefoneWhatsapp } from '@mobloc/shared';

/**
 * Cliente mínimo da Evolution API v2 (WhatsApp por QR Code), instalada na própria VPS.
 * Endpoints conforme a referência oficial (doc.evolution-api.com/v2/api-reference):
 *   POST   /instance/create                 { instanceName, integration: 'WHATSAPP-BAILEYS', qrcode }
 *   GET    /instance/connect/{instance}     → { code, pairingCode, count } (QR para escanear)
 *   GET    /instance/fetchInstances?instanceName= → [{ name, connectionStatus: 'open' | 'connecting' | 'close' }]
 *   DELETE /instance/logout/{instance}
 *   POST   /message/sendText/{instance}     { number, text }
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

  private get inst() {
    return encodeURIComponent(this.cfg.instancia);
  }

  /**
   * Usa GET /instance/fetchInstances?instanceName=… (exige a chave global): o connectionState responde 404 para
   * instância inexistente antes de checar a chave, o que esconderia uma chave errada.
   */
  async estado(): Promise<EstadoWhatsapp> {
    try {
      const r = await this.req<Array<{ name?: string; connectionStatus?: string }>>('GET', `/instance/fetchInstances?instanceName=${this.inst}`);
      const i = Array.isArray(r) ? r.find((x) => x.name === this.cfg.instancia) : undefined;
      if (!i) return 'sem_instancia';
      return i.connectionStatus === 'open' ? 'conectado' : i.connectionStatus === 'connecting' ? 'conectando' : 'desconectado';
    } catch (err) {
      if (err instanceof EvolutionError && err.status === 404) return 'sem_instancia';
      throw err;
    }
  }

  /** Cria a instância se preciso e devolve o QR Code para conectar o número (ou o estado, se já conectado). */
  async conectar(): Promise<{ estado: EstadoWhatsapp; qrCodigo: string | null; qrImagem: string | null; codigoPareamento: string | null }> {
    if ((await this.estado()) === 'sem_instancia') {
      await this.req('POST', '/instance/create', { instanceName: this.cfg.instancia, integration: 'WHATSAPP-BAILEYS', qrcode: true, groupsIgnore: true });
    }
    const r = await this.req<{ code?: string; base64?: string; pairingCode?: string | null; qrcode?: { code?: string; base64?: string; pairingCode?: string | null } }>(
      'GET',
      `/instance/connect/${this.inst}`,
    );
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

  async enviarTexto(telefone: string, texto: string): Promise<void> {
    await this.req('POST', `/message/sendText/${this.inst}`, { number: telefoneWhatsapp(telefone), text: texto });
  }
}
