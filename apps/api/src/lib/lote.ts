import type { ResultadoExclusaoLote } from '@mobloc/shared';
import { DomainError } from './errors';

/**
 * Roda a exclusão de cada item com as mesmas regras da exclusão individual, um por vez, cada um na sua transação:
 * o que pode sai, o que não pode fica com o motivo (sem desfazer os que já saíram). Erro inesperado sobe.
 */
export async function excluirEmLote(ids: string[], excluir: (id: string) => Promise<unknown>): Promise<ResultadoExclusaoLote> {
  const out: ResultadoExclusaoLote = { excluidos: [], recusados: [] };
  for (const id of ids) {
    try {
      await excluir(id);
      out.excluidos.push(id);
    } catch (e) {
      if (!(e instanceof DomainError)) throw e;
      out.recusados.push({ id, code: e.code, mensagem: e.message });
    }
  }
  return out;
}
