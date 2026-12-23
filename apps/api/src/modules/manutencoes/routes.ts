import type { FastifyPluginAsyncZod } from 'fastify-type-provider-zod';
import { idParamSchema, manutencaoCreateSchema, manutencaoListQuerySchema, manutencaoUpdateSchema, podeTransicionarMoto } from '@mobloc/shared';
import { requestContext } from '@/lib/request-context';
import { security } from '@/lib/route-schemas';
import { buildMeta, toSkipTake } from '@/lib/pagination';
import { BusinessRuleError, NotFoundError } from '@/lib/errors';
import { registrarAuditoria } from '@/modules/audit/audit.service';

/** Ordens de serviço. Abrir leva a moto para MANUTENCAO; concluir devolve ao status anterior possível. */
export const manutencaoRoutes: FastifyPluginAsyncZod = async (app) => {
  const tags = ['Manutenção'];
  const gerir = app.requirePermission('manutencoes.gerenciar');

  app.get('/', { preHandler: app.requirePermission('manutencoes.ver'), schema: { tags, summary: 'Ordens de serviço', security, querystring: manutencaoListQuerySchema } }, async (req) => {
    const { db, tenantId } = requestContext(req);
    const where = { tenantId, ...(req.query.status ? { status: req.query.status } : {}), ...(req.query.motoId ? { motoId: req.query.motoId } : {}) };
    const [data, total] = await Promise.all([
      db.manutencao.findMany({ where, include: { moto: { select: { nome: true, cor: true, chassi: true, modelo: true, hodometroKm: true } } }, orderBy: { abertaEm: 'desc' }, ...toSkipTake(req.query) }),
      db.manutencao.count({ where }),
    ]);
    return { data, meta: buildMeta(req.query, total) };
  });

  app.get('/preventivas-pendentes', { preHandler: app.requirePermission('manutencoes.ver'), schema: { tags, summary: 'Preventivas vencidas por km ou data', security } }, async (req) => {
    const { db, tenantId } = requestContext(req);
    const ultimas = await db.manutencao.findMany({
      where: { tenantId, status: 'CONCLUIDA', OR: [{ proximaKm: { not: null } }, { proximaData: { not: null } }] },
      orderBy: { concluidaEm: 'desc' },
      distinct: ['motoId'],
      include: { moto: { select: { nome: true, cor: true, id: true, chassi: true, modelo: true, hodometroKm: true } } },
    });
    const agora = new Date();
    return ultimas.filter((m) => (m.proximaKm !== null && m.moto.hodometroKm >= m.proximaKm) || (m.proximaData !== null && m.proximaData <= agora));
  });

  app.post('/', { preHandler: gerir, schema: { tags, summary: 'Abrir ordem de serviço (moto → MANUTENCAO)', security, body: manutencaoCreateSchema } }, async (req, reply) => {
    const ctx = requestContext(req);
    const r = await ctx.db.$transaction(async (tx) => {
      const moto = await tx.moto.findFirst({ where: { id: req.body.motoId, tenantId: ctx.tenantId, deletedAt: null } });
      if (!moto) throw new NotFoundError('Moto');
      if (moto.status !== 'MANUTENCAO' && !podeTransicionarMoto(moto.status, 'MANUTENCAO')) {
        throw new BusinessRuleError(`Moto ${moto.status} não pode ir para manutenção agora`, 'TRANSICAO_STATUS_INVALIDA');
      }
      const os = await tx.manutencao.create({ data: { ...req.body, tenantId: ctx.tenantId, hodometroKm: req.body.hodometroKm ?? moto.hodometroKm, statusAnteriorMoto: moto.status } });
      if (moto.status !== 'MANUTENCAO') await tx.moto.update({ where: { id: moto.id, tenantId: ctx.tenantId }, data: { status: 'MANUTENCAO' } });
      await registrarAuditoria(tx, ctx.audit, { acao: 'MANUTENCAO_ABERTA', entidade: 'Manutencao', entidadeId: os.id, depois: { motoId: moto.id, statusAnterior: moto.status } });
      return os;
    });
    return reply.status(201).send(r);
  });

  app.patch('/:id', { preHandler: gerir, schema: { tags, summary: 'Atualizar/concluir OS (concluir libera a moto)', security, params: idParamSchema, body: manutencaoUpdateSchema } }, async (req) => {
    const ctx = requestContext(req);
    return ctx.db.$transaction(async (tx) => {
      const os = await tx.manutencao.findFirst({ where: { id: req.params.id, tenantId: ctx.tenantId }, include: { moto: true } });
      if (!os) throw new NotFoundError('Ordem de serviço');
      const finaliza = (req.body.status === 'CONCLUIDA' || req.body.status === 'CANCELADA') && os.status !== 'CONCLUIDA' && os.status !== 'CANCELADA';
      const atualizada = await tx.manutencao.update({ where: { id: os.id, tenantId: ctx.tenantId }, data: { ...req.body, ...(finaliza ? { concluidaEm: new Date() } : {}) } });
      if (finaliza && os.moto.status === 'MANUTENCAO') {
        const outrasAbertas = await tx.manutencao.count({ where: { motoId: os.motoId, tenantId: ctx.tenantId, status: { in: ['ABERTA', 'EM_ANDAMENTO'] }, id: { not: os.id } } });
        if (!outrasAbertas) {
          // Máquina de estados: MANUTENCAO → LOCADA é proibido; a moto sempre volta a DISPONIVEL.
          await tx.moto.update({ where: { id: os.motoId, tenantId: ctx.tenantId }, data: { status: 'DISPONIVEL' } });
          const vigente = await tx.locacao.findFirst({ where: { motoId: os.motoId, tenantId: ctx.tenantId, status: { in: ['ATIVA', 'VENCIDA'] } }, select: { id: true } });
          if (vigente) {
            await tx.alerta.create({ data: { tenantId: ctx.tenantId, motoId: os.motoId, tipo: 'VIOLACAO', severidade: 'ATENCAO', mensagem: `Manutenção concluída com locação ${vigente.id} vigente: registrar nova entrega (vistoria) ou trocar a moto.`, dados: { locacaoId: vigente.id } } });
          }
        }
      }
      await registrarAuditoria(tx, ctx.audit, { acao: finaliza ? `MANUTENCAO_${req.body.status}` : 'MANUTENCAO_ATUALIZADA', entidade: 'Manutencao', entidadeId: os.id, antes: { status: os.status, custo: os.custoCentavos }, depois: req.body });
      return atualizada;
    });
  });
};
