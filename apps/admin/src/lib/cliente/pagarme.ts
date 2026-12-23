/**
 * Tokenização de cartão direto na Pagar.me com a CHAVE PÚBLICA (pk_...).
 * Os dados do cartão vão do navegador para a Pagar.me — nunca passam pela API Mobloc (PCI).
 * A API recebe só o `cardToken`.
 *
 * TODO(pagarme): confirmar com a sua conta o endpoint de tokenização
 * (POST https://api.pagar.me/core/v5/tokens?appId={PUBLIC_KEY}) e se o domínio do webapp
 * precisa ser liberado no Dashboard.
 */
export interface CartaoInput {
  numero: string;
  nome: string;
  validade: string; // MM/AA
  cvv: string;
}

export async function tokenizarCartao(publicKey: string, c: CartaoInput): Promise<string> {
  const [mes, ano] = c.validade.split('/');
  const res = await fetch(`https://api.pagar.me/core/v5/tokens?appId=${encodeURIComponent(publicKey)}`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({
      type: 'card',
      card: { number: c.numero.replace(/\D/g, ''), holder_name: c.nome, exp_month: Number(mes), exp_year: Number(ano?.length === 2 ? `20${ano}` : ano), cvv: c.cvv },
    }),
  });
  const j = (await res.json().catch(() => null)) as { id?: string; message?: string } | null;
  if (!res.ok || !j?.id) throw new Error(j?.message ?? 'Não foi possível validar o cartão');
  return j.id;
}
