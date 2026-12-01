import type { FastifyPluginAsyncZod } from 'fastify-type-provider-zod';
import { z } from 'zod';
import { clienteListQuerySchema, idParamSchema, kycDecisaoSchema, listaRestritivaSchema, Role } from '@mobloc/shared';
import { requestContext } from '@/lib/request-context';
import { security } from '@/lib/route-schemas';
import { buildMeta, toSkipTake } from '@/lib/pagination';
import { BusinessRuleError, NotFoundError } from '@/lib/errors';
import { registrarAuditoria } from '@/modules/audit/audit.service';

const perfilSelect = {
  statusKyc: true,
  motivoReprovacao: true,
  analisadoEm: true,
  score: true,
  listaRestritiva: true,
  motivoRestricao: true,
  dataNascimento: true,
  cep: true,
  logradouro: true,
  numero: true,
  complemento: true,
  bairro: true,
  cidade: true,
  uf: true,
  cnhNumero: true,
  cnhValidade: true,
  consentimentoLgpdEm: true,
  termosVersao: true,
} as const;

export const clienteRoutes: FastifyPluginAsyncZod = async (app) => {
  const tags = ['Clientes'];
  const ler = app.requireRole(Role.ADMIN, Role.ATENDIMENTO, Role.FINANCEIRO, Role.OPERACAO);
  const analisar = app.requireRole(Role.ADMIN, Role.ATENDIMENTO);

  app.get('/', { preHandler: ler, schema: { tags, summary: 'Listar clientes (filtro por KYC, busca, lista restritiva)', security, querystring: clienteListQuerySchema } }, async (req) => {
    const { db, tenantId } = requestContext(req);
    const q = req.query;
    const where = {
      tenantId,
      role: 'CLIENTE' as const,
      deletedAt: null,
      ...(q.statusKyc || q.listaRestritiva !== undefined
        ? { clienteProfile: { ...(q.statusKyc ? { statusKyc: q.statusKyc } : {}), ...(q.listaRestritiva !== undefined ? { listaRestritiva: q.listaRestritiva } : {}) } }
        : {}),
      ...(q.busca
        ? { OR: [{ nome: { contains: q.busca, mode: 'insensitive' as const } }, { email: { contains: q.busca.toLowerCase() } }, { cpf: { contains: q.busca.replace(/\D/g, '') || q.busca } }] }
        : {}),
    };
    const [data, total] = await Promise.all([
      db.user.findMany({
        where,
        select: { id: true, nome: true, email: true, cpf: true, telefone: true, ativo: true, createdAt: true, clienteProfile: { select: { statusKyc: true, score: true, listaRestritiva: true } } },
        orderBy: { createdAt: 'desc' },
        ...toSkipTake(q),
      }),
      db.user.count({ where }),
    ]);
    return { data, meta: buildMeta(q, total) };
  });

  app.get('/:id', { preHandler: ler, schema: { tags, summary: 'Ficha do cliente: perfil, documentos, locações e financeiro', security, params: idParamSchema } }, async (req) => {
    const { db, tenantId } = requestContext(req);
    const cliente = await db.user.findFirst({
      where: { id: req.params.id, tenantId, role: 'CLIENTE', deletedAt: null },
      select: {
        id: true,
        nome: true,
        email: true,
        cpf: true,
        telefone: true,
        ativo: true,
        createdAt: true,
        clienteProfile: { select: perfilSelect },
        documentos: { where: { deletedAt: null }, select: { id: true, tipo: true, mimeType: true, tamanhoBytes: true, createdAt: true } },
        locacoes: { orderBy: { createdAt: 'desc' }, take: 20, select: { id: true, status: true, statusPagamento: true, dataInicio: true, dataFim: true, valorCentavos: true, moto: { select: { chassi: true, modelo: true, cor: true } } } },
      },
    });
    if (!cliente) throw new NotFoundError('Cliente');
    const financeiro = await db.pagamento.groupBy({
      by: ['status'],
      where: { tenantId, locacao: { clienteId: cliente.id } },
      _sum: { valorCentavos: true },
      _count: true,
    });
    return { ...cliente, financeiro };
  });

  app.get('/:id/documentos/:docId', { preHandler: analisar, schema: { tags, summary: 'Baixar documento KYC (descriptografado, acesso auditado)', security, params: z.object({ id: z.string(), docId: z.string() }) } }, async (req, reply) => {
    const ctx = requestContext(req);
    const doc = await ctx.db.documento.findFirst({ where: { id: req.params.docId, userId: req.params.id, tenantId: ctx.tenantId, deletedAt: null } });
    if (!doc) throw new NotFoundError('Documento');
    const bruto = await app.storage.get(doc.storageKey);
    await registrarAuditoria(ctx.db, ctx.audit, { acao: 'DOCUMENTO_ACESSADO', entidade: 'Documento', entidadeId: doc.id, depois: { tipo: doc.tipo, clienteId: req.params.id } });
    return reply.type(doc.mimeType).header('Cache-Control', 'no-store').send(doc.criptografado ? app.cipher.decrypt(bruto) : bruto);
  });

  app.patch('/:id/kyc', { preHandler: analisar, schema: { tags, summary: 'Aprovar ou reprovar KYC (motivo obrigatório ao reprovar)', security, params: idParamSchema, body: kycDecisaoSchema } }, async (req) => {
    const ctx = requestContext(req);
    const perfil = await ctx.db.clienteProfile.findFirst({ where: { userId: req.params.id, tenantId: ctx.tenantId } });
    if (!perfil) throw new NotFoundError('Cliente');
    if (req.body.decisao === 'APROVADO' && perfil.listaRestritiva) throw new BusinessRuleError('Cliente está na lista restritiva', 'CLIENTE_RESTRITO');
    const atualizado = await ctx.db.$transaction(async (tx) => {
      const p = await tx.clienteProfile.update({
        where: { id: perfil.id, tenantId: ctx.tenantId },
        data: {
          statusKyc: req.body.decisao,
          motivoReprovacao: req.body.decisao === 'REPROVADO' ? req.body.motivo : null,
          analisadoPorId: ctx.userId,
          analisadoEm: new Date(),
          ...(req.body.score !== undefined ? { score: req.body.score } : {}),
        },
        select: perfilSelect,
      });
      await registrarAuditoria(tx, ctx.audit, { acao: `KYC_${req.body.decisao}`, entidade: 'ClienteProfile', entidadeId: perfil.id, antes: { statusKyc: perfil.statusKyc }, depois: { statusKyc: p.statusKyc, motivo: req.body.motivo } });
      return p;
    });
    await app.notifier.notificar({
      tenantId: ctx.tenantId,
      userId: req.params.id,
      tipo: 'KYC',
      titulo: req.body.decisao === 'APROVADO' ? 'Cadastro aprovado! 🎉' : 'Cadastro não aprovado',
      corpo: req.body.decisao === 'APROVADO' ? 'Você já pode alugar sua moto elétrica Mobloc.' : `Motivo: ${req.body.motivo}. Você pode reenviar os documentos pelo app.`,
      canais: ['PUSH', 'EMAIL'],
    });
    return atualizado;
  });

  app.patch('/:id/lista-restritiva', { preHandler: app.requireRole(Role.ADMIN), schema: { tags, summary: 'Incluir/remover da lista restritiva', security, params: idParamSchema, body: listaRestritivaSchema } }, async (req) => {
    const ctx = requestContext(req);
    const perfil = await ctx.db.clienteProfile.findFirst({ where: { userId: req.params.id, tenantId: ctx.tenantId } });
    if (!perfil) throw new NotFoundError('Cliente');
    return ctx.db.$transaction(async (tx) => {
      const p = await tx.clienteProfile.update({
        where: { id: perfil.id, tenantId: ctx.tenantId },
        data: { listaRestritiva: req.body.restrito, motivoRestricao: req.body.motivo },
        select: perfilSelect,
      });
      await registrarAuditoria(tx, ctx.audit, { acao: req.body.restrito ? 'LISTA_RESTRITIVA_INCLUIDO' : 'LISTA_RESTRITIVA_REMOVIDO', entidade: 'ClienteProfile', entidadeId: perfil.id, depois: req.body });
      return p;
    });
  });
};
