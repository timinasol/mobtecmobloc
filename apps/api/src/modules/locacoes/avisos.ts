import { formatarBRL } from '@mobloc/shared';
import type { RequestContext } from '@/lib/request-context';
import { avisarEquipe } from '@/modules/alertas/equipe';

type Deps = Parameters<typeof avisarEquipe>[1];

/** Alerta "Locação aberta" para a equipe (o painel de quem abriu mostra sem tocar o som). */
export async function avisarLocacaoNova(ctx: RequestContext, deps: Deps, locacaoId: string, autorNome: string) {
  const loc = await ctx.db.locacao.findFirst({
    where: { id: locacaoId, tenantId: ctx.tenantId },
    select: { id: true, motoId: true, valorCentavos: true, caucaoCentavos: true, cliente: { select: { nome: true } }, moto: { select: { nome: true, cor: true } }, plano: { select: { nome: true } } },
  });
  if (!loc) return;
  const moto = [loc.moto.nome, loc.moto.cor].filter(Boolean).join(' ');
  await avisarEquipe(ctx.db, deps, {
    tenantId: ctx.tenantId,
    tipo: 'LOCACAO_NOVA',
    severidade: 'INFO',
    motoId: loc.motoId,
    mensagem: `Locação aberta: ${loc.cliente.nome} · ${moto} · plano ${loc.plano.nome} · ${formatarBRL(loc.valorCentavos + loc.caucaoCentavos)} (por ${autorNome}). Próximo passo: o cliente assinar o contrato.`,
    dados: { locacaoId: loc.id },
    link: `/painel/locacoes/${loc.id}`,
    autorId: ctx.userId,
    titulo: 'Nova locação',
  });
}
