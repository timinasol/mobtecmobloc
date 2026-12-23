import { criarContratoService } from './factory';
import type { FastifyPluginAsyncZod } from 'fastify-type-provider-zod';
import { z } from 'zod';
import { assinarContratoSchema, contratoTemplateCreateSchema, idParamSchema, Role, substituirCamposContrato } from '@mobloc/shared';
import { ValidationError } from '@/lib/errors';
import { documentoParaMarcacao, formatoDoArquivo } from './importar';
import { variaveisEmpresa } from './service';
import { requestContext } from '@/lib/request-context';
import { security } from '@/lib/route-schemas';

export const contratoRoutes: FastifyPluginAsyncZod = async (app) => {
  const tags = ['Contratos'];
  const service = criarContratoService(app);
  const ler = app.requirePermission('contratos.ver');

  app.get('/templates', { preHandler: app.requirePermission('contratos.templates'), schema: { tags, summary: 'Templates de contrato (todas as versões)', security } }, async (req) => {
    const { db, tenantId } = requestContext(req);
    await service.templateAtivo(tenantId, 'CONTRATO');
    await service.templateAtivo(tenantId, 'ADITIVO');
    return db.contratoTemplate.findMany({ where: { tenantId }, orderBy: [{ tipo: 'asc' }, { versao: 'desc' }] });
  });

  app.post('/templates', { preHandler: app.requirePermission('contratos.templates'), schema: { tags, summary: 'Publicar nova versão de template (variáveis {{...}})', security, body: contratoTemplateCreateSchema } }, async (req, reply) => {
    const ctx = requestContext(req);
    return reply.status(201).send(await service.novaVersaoTemplate(ctx.tenantId, req.body, ctx.audit));
  });

  app.post(
    '/templates/importar',
    {
      preHandler: app.requirePermission('contratos.templates'),
      config: { rateLimit: { max: 30, timeWindow: '15 minutes' } },
      schema: {
        tags,
        summary: 'Anexar contrato (Word .docx, PDF ou .txt): converte para o modelo e troca os campos reconhecidos pelas variáveis',
        description: 'Não publica nada: devolve o texto para a equipe revisar os campos pendentes ([[CAMPO n: ...]]) e publicar em POST /contratos/templates.',
        security,
        consumes: ['multipart/form-data'],
        response: {
          200: z.object({
            nomeArquivo: z.string(),
            formato: z.enum(['docx', 'pdf', 'texto']),
            conteudo: z.string(),
            trocas: z.array(z.object({ trecho: z.string(), variavel: z.string(), vezes: z.number().int() })),
            pendentes: z.array(z.object({ marcador: z.string(), original: z.string(), contexto: z.string() })),
          }),
        },
      },
    },
    async (req) => {
      const { db, tenantId } = requestContext(req);
      const file = await req.file();
      if (!file) throw new ValidationError('Envie o contrato no campo `file`');
      const formato = formatoDoArquivo(file.filename, file.mimetype);
      if (!formato) throw new ValidationError('Formato não aceito. Envie em Word (.docx), PDF ou .txt.', { recebido: file.mimetype }, 'FORMATO_NAO_ACEITO');
      const buffer = await file.toBuffer();
      const marcacao = await documentoParaMarcacao(buffer, formato);
      const tenant = await db.tenant.findUniqueOrThrow({ where: { id: tenantId }, select: { nome: true, cnpj: true, configuracoes: true } });
      const { empresa } = variaveisEmpresa(tenant);
      const r = substituirCamposContrato(marcacao, { razaoSocial: empresa.razaoSocial, cnpj: empresa.cnpj });
      return { nomeArquivo: file.filename, formato, ...r };
    },
  );

  app.get('/', { preHandler: ler, schema: { tags, summary: 'Listar contratos', security, querystring: z.object({ locacaoId: z.string().optional(), status: z.enum(['PENDENTE', 'ASSINADO', 'CANCELADO']).optional() }) } }, async (req) => {
    const { db, tenantId } = requestContext(req);
    return db.contrato.findMany({
      where: { tenantId, ...(req.query.locacaoId ? { locacaoId: req.query.locacaoId } : {}), ...(req.query.status ? { status: req.query.status } : {}) },
      select: { id: true, tipo: true, status: true, hashSha256: true, hashAssinadoSha256: true, assinadoEm: true, createdAt: true, locacaoId: true, provedorAssinatura: true, envelopeId: true, statusExterno: true, motivoRecusa: true, template: { select: { versao: true, nome: true } }, assinatura: { select: { ip: true, dispositivo: true, lat: true, lng: true, assinadoEm: true } } },
      orderBy: { createdAt: 'desc' },
      take: 200,
    });
  });

  app.get('/:id/pdf', { preHandler: ler, schema: { tags, summary: 'URL temporária do PDF (assinado, se houver)', security, params: idParamSchema } }, async (req) => service.urlPdf(req.user.tenantId, req.params.id));

  app.post('/:id/reenviar', { preHandler: app.requirePermission('contratos.operar'), schema: { tags, summary: 'Reenviar link de assinatura (Clicksign) ao cliente', security, params: idParamSchema } }, async (req) => {
    const c = await service.reenviar(req.user.tenantId, req.params.id);
    return { ok: true, envelopeId: c.envelopeId };
  });

  app.post('/locacao/:id/gerar', { preHandler: app.requirePermission('contratos.operar'), schema: { tags, summary: 'Gerar (ou regerar) o contrato de uma locação', security, params: idParamSchema } }, async (req) => service.gerarParaLocacao(req.user.tenantId, req.params.id));
};

/** Contratos no app do cliente. */
export const meContratoRoutes: FastifyPluginAsyncZod = async (app) => {
  const tags = ['App do cliente'];
  const service = criarContratoService(app);
  const cliente = app.requireRole(Role.CLIENTE);

  app.get('/contratos', { preHandler: cliente, schema: { tags, summary: 'Meus contratos e aditivos', security } }, async (req) => {
    const { db, tenantId, userId } = requestContext(req);
    return db.contrato.findMany({
      where: { tenantId, locacao: { clienteId: userId } },
      select: { id: true, tipo: true, status: true, assinadoEm: true, createdAt: true, conteudoRenderizado: true, provedorAssinatura: true, statusExterno: true, locacao: { select: { id: true, dataInicio: true, dataFim: true } } },
      orderBy: { createdAt: 'desc' },
    });
  });

  app.get('/contratos/:id/pdf', { preHandler: cliente, schema: { tags, summary: 'Baixar PDF do contrato', security, params: idParamSchema } }, async (req) => service.urlPdf(req.user.tenantId, req.params.id, req.user.sub));

  app.post('/contratos/:id/reenviar', { preHandler: cliente, schema: { tags, summary: 'Reenviar meu link de assinatura (Clicksign)', security, params: idParamSchema } }, async (req) => {
    await service.reenviar(req.user.tenantId, req.params.id, req.user.sub);
    return { ok: true };
  });

  app.get('/contratos/:id/assinatura-embutida', { preHandler: cliente, schema: { tags, summary: 'Dados do widget da Clicksign para assinar dentro do app (null = a empresa não usa assinatura embutida)', security, params: idParamSchema, response: { 200: z.object({ signatarioId: z.string(), endpoint: z.string() }).nullable() } } }, async (req) => {
    const ctx = requestContext(req);
    return service.assinaturaEmbutida(ctx.tenantId, req.params.id, ctx.userId);
  });

  app.post('/contratos/:id/assinar', { preHandler: cliente, schema: { tags, summary: 'Assinar contrato no app (leitura completa + aceite + desenho de assinatura/selfie)', security, params: idParamSchema, body: assinarContratoSchema } }, async (req) => {
    const ctx = requestContext(req);
    return service.assinar(ctx.tenantId, req.params.id, ctx.userId, { ...req.body, ip: req.ip, userAgent: req.headers['user-agent'] ?? null });
  });
};
