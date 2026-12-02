import type { Prisma, PrismaClient } from '@prisma/client';
import {
  CATALOGO_INTEGRACOES,
  isProvedorId,
  provedorIntegracao,
  validarValoresIntegracao,
  type IntegracaoSalvarInput,
  type IntegracaoVisao,
  type ProvedorId,
} from '@mobloc/shared';
import type { Env } from '@/config/env';
import type { DocumentCipher } from '@/lib/crypto';
import { ValidationError } from '@/lib/errors';

const TTL_MS = 30_000;

/** Integração já decifrada (uso interno da API — nunca devolver ao navegador). */
export interface IntegracaoSalva {
  id: string;
  provedor: ProvedorId;
  ativo: boolean;
  /** Campos comuns + segredos, todos em texto. */
  valores: Record<string, string>;
  versao: number;
  ultimoTeste: { em: Date; ok: boolean; mensagem: string } | null;
  atualizadoEm: Date;
}

const camposSegredo = (id: ProvedorId) => new Set(provedorIntegracao(id).campos.filter((c) => c.tipo === 'segredo').map((c) => c.chave));
const final = (v: string) => (v.length > 8 ? v.slice(-4) : null);

/**
 * Guarda as credenciais por empresa: campos comuns em `config` (JSON) e segredos cifrados (AES-256-GCM).
 * Cache curto por empresa, invalidado ao salvar/remover.
 */
export class IntegracoesService {
  private readonly cache = new Map<string, { expira: number; itens: Map<ProvedorId, IntegracaoSalva> }>();

  constructor(
    private readonly prisma: PrismaClient,
    private readonly cipher: DocumentCipher,
    private readonly env: Env,
  ) {}

  private decifrar(segredos: Uint8Array | null): Record<string, string> {
    if (!segredos) return {};
    try {
      return JSON.parse(this.cipher.decrypt(Buffer.from(segredos)).toString('utf8')) as Record<string, string>;
    } catch {
      // Chave de criptografia trocada: trata como sem segredos (o painel mostra que é preciso preencher de novo).
      return {};
    }
  }

  private montar(row: { id: string; provedor: string; ativo: boolean; config: Prisma.JsonValue; segredos: Uint8Array | null; ultimoTesteEm: Date | null; ultimoTesteOk: boolean | null; ultimoTesteMensagem: string | null; updatedAt: Date }): IntegracaoSalva | null {
    if (!isProvedorId(row.provedor)) return null;
    const config = (row.config && typeof row.config === 'object' && !Array.isArray(row.config) ? row.config : {}) as Record<string, string>;
    return {
      id: row.id,
      provedor: row.provedor,
      ativo: row.ativo,
      valores: { ...config, ...this.decifrar(row.segredos) },
      versao: row.updatedAt.getTime(),
      ultimoTeste: row.ultimoTesteEm ? { em: row.ultimoTesteEm, ok: !!row.ultimoTesteOk, mensagem: row.ultimoTesteMensagem ?? '' } : null,
      atualizadoEm: row.updatedAt,
    };
  }

  async doTenant(tenantId: string): Promise<Map<ProvedorId, IntegracaoSalva>> {
    const c = this.cache.get(tenantId);
    if (c && c.expira > Date.now()) return c.itens;
    const rows = await this.prisma.integracao.findMany({ where: { tenantId } });
    const itens = new Map<ProvedorId, IntegracaoSalva>();
    for (const r of rows) {
      const m = this.montar(r);
      if (m) itens.set(m.provedor, m);
    }
    this.cache.set(tenantId, { expira: Date.now() + TTL_MS, itens });
    return itens;
  }

  /** Configuração ativa no painel para o provedor, ou `null` (vale o .env). */
  async ativa(tenantId: string, provedor: ProvedorId): Promise<IntegracaoSalva | null> {
    const i = (await this.doTenant(tenantId)).get(provedor);
    return i?.ativo ? i : null;
  }

  /** Todas as empresas com o provedor ativo (validação de webhooks que chegam sem empresa). */
  async ativasDeTodos(provedor: ProvedorId): Promise<Array<IntegracaoSalva & { tenantId: string }>> {
    const rows = await this.prisma.integracao.findMany({ where: { provedor, ativo: true } });
    return rows.flatMap((r) => {
      const m = this.montar(r);
      return m ? [{ ...m, tenantId: r.tenantId }] : [];
    });
  }

  invalidar(tenantId: string) {
    this.cache.delete(tenantId);
  }

  /** Quais provedores estão valendo pelo .env do servidor. */
  private configuradoNoEnv(id: ProvedorId): boolean {
    const e = this.env;
    switch (id) {
      case 'traccar':
        return e.TRACKER_PROVIDER === 'traccar';
      case 'pagarme':
        return e.PAYMENT_PROVIDER === 'pagarme';
      case 'clicksign':
        return e.SIGNATURE_PROVIDER === 'clicksign';
      case 'whatsapp':
        return e.NOTIFICATION_PROVIDER === 'real' && !!e.WHATSAPP_API_URL;
      case 'email':
        return e.NOTIFICATION_PROVIDER === 'real' && !!e.SMTP_URL;
      default:
        return false;
    }
  }

  async listarVisao(tenantId: string): Promise<IntegracaoVisao[]> {
    const itens = await this.doTenant(tenantId);
    return CATALOGO_INTEGRACOES.map((p): IntegracaoVisao => {
      const i = itens.get(p.id);
      const segredosDoProvedor = camposSegredo(p.id);
      const valores: Record<string, string> = {};
      const segredos: IntegracaoVisao['segredos'] = {};
      for (const c of p.campos) {
        const v = i?.valores[c.chave] ?? '';
        if (segredosDoProvedor.has(c.chave)) segredos[c.chave] = { preenchido: !!v, final: v ? final(v) : null };
        else valores[c.chave] = v;
      }
      return {
        provedor: p.id,
        origem: i?.ativo ? 'painel' : this.configuradoNoEnv(p.id) ? 'env' : 'nenhuma',
        ativo: !!i?.ativo,
        valores,
        segredos,
        ultimoTeste: i?.ultimoTeste ? { em: i.ultimoTeste.em.toISOString(), ok: i.ultimoTeste.ok, mensagem: i.ultimoTeste.mensagem } : null,
        atualizadoEm: i ? i.atualizadoEm.toISOString() : null,
      };
    });
  }

  /**
   * Mescla com o que já está salvo (segredo em branco = mantém; `null` = apaga), valida e grava.
   * Devolve `antes`/`depois` sem segredos, para a auditoria.
   */
  /** Valores finais: o enviado por cima do salvo (segredo em branco mantém; `null` apaga; vazio usa o padrão). */
  async mesclar(tenantId: string, provedor: ProvedorId, enviados: IntegracaoSalvarInput['valores']) {
    const p = provedorIntegracao(provedor);
    const segredosDoProvedor = camposSegredo(provedor);
    const atual = (await this.doTenant(tenantId)).get(provedor);
    const valores: Record<string, string> = {};
    for (const c of p.campos) {
      const enviado = enviados[c.chave];
      const anterior = atual?.valores[c.chave];
      if (enviado === null) continue;
      if (enviado === undefined || (segredosDoProvedor.has(c.chave) && enviado.trim() === '')) {
        if (anterior) valores[c.chave] = anterior;
        else if (c.padrao) valores[c.chave] = c.padrao;
        continue;
      }
      if (enviado.trim()) valores[c.chave] = enviado.trim();
    }
    return { valores, atual };
  }

  async salvar(tenantId: string, provedor: ProvedorId, input: IntegracaoSalvarInput, usuarioId: string | null) {
    const segredosDoProvedor = camposSegredo(provedor);
    const { valores, atual } = await this.mesclar(tenantId, provedor, input.valores);
    if (input.ativo) {
      const erros = validarValoresIntegracao(provedor, valores);
      if (Object.keys(erros).length) throw new ValidationError('Confira os campos da integração', erros);
    }

    const config: Record<string, string> = {};
    const segredos: Record<string, string> = {};
    for (const [k, v] of Object.entries(valores)) (segredosDoProvedor.has(k) ? segredos : config)[k] = v;
    const cifrado = Object.keys(segredos).length ? new Uint8Array(this.cipher.encrypt(Buffer.from(JSON.stringify(segredos), 'utf8'))) : null;

    await this.prisma.integracao.upsert({
      where: { tenantId_provedor: { tenantId, provedor } },
      create: { tenantId, provedor, ativo: input.ativo, config, segredos: cifrado, atualizadoPorId: usuarioId },
      update: { ativo: input.ativo, config, segredos: cifrado, atualizadoPorId: usuarioId, ultimoTesteEm: null, ultimoTesteOk: null, ultimoTesteMensagem: null },
    });
    this.invalidar(tenantId);

    const resumo = (v: Record<string, string> | undefined, ativo: boolean | undefined) =>
      v ? { ativo, campos: Object.fromEntries(Object.entries(v).map(([k, x]) => [k, segredosDoProvedor.has(k) ? '••••' : x])) } : null;
    return { antes: resumo(atual?.valores, atual?.ativo), depois: resumo(valores, input.ativo) };
  }

  async remover(tenantId: string, provedor: ProvedorId) {
    await this.prisma.integracao.deleteMany({ where: { tenantId, provedor } });
    this.invalidar(tenantId);
  }

  async registrarTeste(tenantId: string, provedor: ProvedorId, ok: boolean, mensagem: string) {
    await this.prisma.integracao.updateMany({
      where: { tenantId, provedor },
      data: { ultimoTesteEm: new Date(), ultimoTesteOk: ok, ultimoTesteMensagem: mensagem.slice(0, 500) },
    });
    this.invalidar(tenantId);
  }
}
