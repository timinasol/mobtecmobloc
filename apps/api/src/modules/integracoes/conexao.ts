import type { ProvedorId } from '@mobloc/shared';
import { PaymentGatewayError } from '@/integrations/payment';
import { TrackerDeviceNotFoundError } from '@/integrations/tracker';
import { SignatureProviderError } from '@/integrations/signature';
import { verificarSmtp } from '@/integrations/notification';
import { CieloError } from '@/integrations/maquininha/cielo.client';
import { CieloLinkError } from '@/integrations/cielo-link/cielo-link.client';
import type { IntegracoesRuntime } from './runtime';

export interface ResultadoTeste {
  ok: boolean;
  mensagem: string;
}

const statusDe = (err: unknown): number | undefined => {
  const e = err as { status?: number; cause?: { status?: number } };
  return e?.status ?? e?.cause?.status;
};

const falhaAuth = (status: number | undefined) => status === 401 || status === 403;

/**
 * Testes de conexão, todos só de leitura e usando chamadas que os adaptadores já fazem.
 * Um "não encontrado" (404) com credenciais aceitas conta como conexão boa.
 */
export async function testarConexao(rt: IntegracoesRuntime, provedor: ProvedorId, v: Record<string, string>, fetchImpl: typeof fetch = fetch): Promise<ResultadoTeste> {
  switch (provedor) {
    case 'traccar': {
      try {
        // Mesmo endpoint usado para vincular motos: GET /api/devices?uniqueId=...
        await rt.criarTraccar(v).resolveDeviceId('mobloc-teste-de-conexao');
        return { ok: true, mensagem: 'Conectado ao Traccar.' };
      } catch (err) {
        if (err instanceof TrackerDeviceNotFoundError) return { ok: true, mensagem: 'Conectado ao Traccar.' };
        const s = statusDe(err);
        if (falhaAuth(s)) return { ok: false, mensagem: 'O Traccar recusou o acesso: confira o token ou o usuário e a senha.' };
        return { ok: false, mensagem: s ? `O Traccar respondeu HTTP ${s}.` : 'Não foi possível falar com o servidor do Traccar: confira o endereço.' };
      }
    }
    case 'pagarme': {
      try {
        // Consulta de cobrança (GET /charges/{id}) com um id que não existe: 404 = chave aceita.
        await rt.criarPagarme(v).consultarCobranca('ch_mobloc_teste_conexao');
        return { ok: true, mensagem: 'Conectado à Pagar.me.' };
      } catch (err) {
        const s = err instanceof PaymentGatewayError ? err.status : undefined;
        if (s === 404) return { ok: true, mensagem: 'Conectado à Pagar.me.' };
        if (falhaAuth(s)) return { ok: false, mensagem: 'A Pagar.me recusou a chave secreta.' };
        return { ok: false, mensagem: (err as Error).message };
      }
    }
    case 'cielo': {
      try {
        // Consulta de pedido (GET /orders/{id}) com um id que não existe: 404 = credenciais aceitas.
        await rt.criarCielo(v).consultarPedido('00000000-0000-0000-0000-000000000000');
        return { ok: true, mensagem: 'Conectado à Cielo.' };
      } catch (err) {
        const s = err instanceof CieloError ? err.status : undefined;
        if (s === 404) return { ok: true, mensagem: 'Conectado à Cielo.' };
        if (falhaAuth(s)) return { ok: false, mensagem: 'A Cielo recusou as credenciais: confira Client-ID, Access token, Merchant ID e o ambiente (produção ou sandbox).' };
        return { ok: false, mensagem: (err as Error).message };
      }
    }
    case 'cielo_link': {
      try {
        // Só gera o token (POST /v2/token): não cria link nem cobrança.
        await rt.criarCieloLink(v).obterToken();
        return { ok: true, mensagem: 'Conectado ao Link de Pagamento Cielo.' };
      } catch (err) {
        const s = err instanceof CieloLinkError ? err.status : undefined;
        if (s === 400 || falhaAuth(s)) return { ok: false, mensagem: 'A Cielo recusou o ClientId e o ClientSecret do Link de Pagamento.' };
        return { ok: false, mensagem: (err as Error).message };
      }
    }
    case 'clicksign': {
      try {
        // GET /envelopes?page[size]=1: leitura simples, não cria nada na conta.
        await rt.criarClicksign(v).testarConexao();
        return { ok: true, mensagem: v.ambiente === 'sandbox' ? 'Conectado à Clicksign (sandbox).' : 'Conectado à Clicksign.' };
      } catch (err) {
        const s = err instanceof SignatureProviderError ? err.status : undefined;
        if (falhaAuth(s)) return { ok: false, mensagem: 'A Clicksign recusou o access token. Confira também o ambiente (produção ou sandbox).' };
        return { ok: false, mensagem: (err as Error).message };
      }
    }
    case 'omie': {
      // Documentação oficial: https://app.omie.com.br/api/v1/geral/empresas/ → método ListarEmpresas (somente leitura).
      try {
        const res = await fetchImpl('https://app.omie.com.br/api/v1/geral/empresas/', {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({ call: 'ListarEmpresas', app_key: v.appKey, app_secret: v.appSecret, param: [{ pagina: 1, registros_por_pagina: 1 }] }),
          signal: AbortSignal.timeout(15_000),
        });
        const corpo = (await res.json().catch(() => ({}))) as { faultstring?: string; empresas_cadastro?: Array<{ razao_social?: string }> };
        if (res.ok && !corpo.faultstring) {
          const nome = corpo.empresas_cadastro?.[0]?.razao_social;
          return { ok: true, mensagem: nome ? `Conectado ao Omie (${nome}).` : 'Conectado ao Omie.' };
        }
        return { ok: false, mensagem: corpo.faultstring ? `O Omie respondeu: ${corpo.faultstring}` : `O Omie respondeu HTTP ${res.status}.` };
      } catch {
        return { ok: false, mensagem: 'Não foi possível falar com o Omie agora.' };
      }
    }
    case 'whatsapp': {
      const evo = rt.evolution(v);
      if (!evo) return { ok: false, mensagem: 'Teste disponível só para a Evolution API. No provedor genérico, salve e use “Enviar mensagem de teste”.' };
      try {
        const estado = await evo.estado();
        const msg = {
          conectado: 'Servidor da Evolution respondeu e o número está conectado.',
          conectando: 'Servidor da Evolution respondeu; o número está aguardando a leitura do QR Code.',
          desconectado: 'Servidor da Evolution respondeu; falta conectar o número (QR Code).',
          sem_instancia: 'Servidor da Evolution respondeu; salve e conecte o número pelo QR Code.',
        }[estado];
        return { ok: true, mensagem: msg };
      } catch (err) {
        const s = statusDe(err);
        if (falhaAuth(s)) return { ok: false, mensagem: 'A Evolution recusou a chave da API: confira a EVOLUTION_API_KEY.' };
        return { ok: false, mensagem: (err as Error).message };
      }
    }
    case 'email': {
      try {
        await verificarSmtp(v.smtpUrl!);
        return { ok: true, mensagem: 'Servidor de e-mail aceitou o login.' };
      } catch (err) {
        return { ok: false, mensagem: `O servidor de e-mail recusou: ${(err as Error).message}` };
      }
    }
    default:
      return { ok: false, mensagem: 'Teste de conexão ainda não disponível para esta integração.' };
  }
}
