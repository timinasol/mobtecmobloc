/**
 * Link de primeiro acesso recém-gerado: guardado só nesta aba (sessionStorage) para a ficha do cliente
 * mostrar uma vez, sem passar o token pela URL nem pelo histórico do navegador.
 */
const chave = (id: string) => `mobloc:link-acesso:${id}`;

export function guardarLinkAcesso(clienteId: string, link: string) {
  try {
    sessionStorage.setItem(chave(clienteId), link);
  } catch {
    /* sem storage: a ficha permite gerar de novo */
  }
}

export function lerLinkAcesso(clienteId: string): string | null {
  try {
    return sessionStorage.getItem(chave(clienteId));
  } catch {
    return null;
  }
}
