import type { FastifyPluginAsyncZod } from 'fastify-type-provider-zod';
import { z } from 'zod';
import { randomBytes } from 'node:crypto';
import {
  clienteCadastroPainelSchema,
  clienteListQuerySchema,
  documentoTipoSchema,
  isDocumentoIdentidade,
  idParamSchema,
  kycDecisaoSchema,
  listaRestritivaSchema,
  senhaSchema,
  type ConferenciaPresencial,
} from '@mobloc/shared';
import { requestContext } from '@/lib/request-context';
import { erros, security } from '@/lib/route-schemas';
import { buildMeta, toSkipTake } from '@/lib/pagination';
import { BusinessRuleError, ConflictError, NotFoundError, ValidationError } from '@/lib/errors';
import { isUniqueViolation } from '@/lib/prisma';
import { sha256 } from '@/lib/crypto';
import { gerarStorageKey, TIPOS_PERMITIDOS } from '@/lib/storage-keys';
import { gerarTokenSenha, linkDefinirSenha } from '@/lib/token-acesso';
import { hashSenha } from '@/modules/auth/service';
import { registrarAuditoria } from '@/modules/audit/audit.service';
import { LgpdService } from '@/modules/me/lgpd.service';
import { excluirEmLote } from '@/lib/lote';
import { exclusaoLoteSchema, resultadoExclusaoLoteSchema } from '@mobloc/shared';
import { avisarEquipe } from '@/modules/alertas/equipe';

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

/** Link de primeiro acesso: o cliente cadastrado no painel define a própria senha por ele. */
const VALIDADE_PRIMEIRO_ACESSO = '7d';

export const clienteRoutes: FastifyPluginAsyncZod = async (app) => {
  const tags = ['Clientes'];
  const ler = app.requirePermission('clientes.ver');
  const analisar = app.requirePermission('clientes.analisar');
  const cadastrar = app.requirePermission('clientes.cadastrar');

  /** Envia o link por e-mail/WhatsApp e o devolve (a equipe pode mandar por outro meio enquanto o cliente não criou a senha). */
  async function enviarPrimeiroAcesso(user: { id: string; tenantId: string; role: string; nome: string; senhaHash: string }): Promise<string> {
    const token = gerarTokenSenha(app, user, VALIDADE_PRIMEIRO_ACESSO);
    const link = linkDefinirSenha(app, token);
    await app.notifier.notificar({
      tenantId: user.tenantId,
      userId: user.id,
      tipo: 'PRIMEIRO_ACESSO',
      titulo: 'Seu cadastro na Mobloc',
      corpo: `Olá, ${user.nome.split(' ')[0]}! Crie sua senha para entrar no app Mobloc (o link vale 7 dias): ${link}`,
      canais: ['EMAIL', 'WHATSAPP'],
    });
    return link;
  }

  /** Cadastrado pelo painel e ainda sem senha própria: só aí a equipe pode ver o link (depois disso, só o cliente recebe). */
  async function aguardandoPrimeiraSenha(tenantId: string, userId: string): Promise<boolean> {
    const acoes = await app.prisma.auditLog.findMany({
      where: { tenantId, entidade: 'User', entidadeId: userId, acao: { in: ['CLIENTE_CADASTRADO_PAINEL', 'SENHA_REDEFINIDA'] } },
      select: { acao: true },
    });
    return acoes.some((a) => a.acao === 'CLIENTE_CADASTRADO_PAINEL') && !acoes.some((a) => a.acao === 'SENHA_REDEFINIDA');
  }

  const respostaAcesso = z.object({ ok: z.literal(true), linkAcesso: z.string().url().nullable() });

  app.post(
    '/',
    {
      preHandler: cadastrar,
      schema: {
        tags,
        summary: 'Cadastrar cliente pelo painel (atendimento presencial). O cliente cria a senha pelo link de primeiro acesso',
        security,
        body: clienteCadastroPainelSchema,
        response: { 201: z.object({ id: z.string(), acessoEnviado: z.boolean(), linkAcesso: z.string().url() }), ...erros },
      },
    },
    async (req, reply) => {
      const ctx = requestContext(req);
      const b = req.body;
      let user;
      try {
        user = await ctx.db.$transaction(async (tx) => {
          // Senha aleatória que ninguém conhece: o acesso só existe depois que o cliente define a dele.
          const u = await tx.user.create({
            data: { tenantId: ctx.tenantId, nome: b.nome, email: b.email, cpf: b.cpf, telefone: b.telefone, senhaHash: await hashSenha(randomBytes(32).toString('base64url')), role: 'CLIENTE' },
          });
          await tx.clienteProfile.create({
            data: {
              tenantId: ctx.tenantId,
              userId: u.id,
              dataNascimento: b.dataNascimento,
              ...(b.endereco ?? {}),
              cnhNumero: b.cnhNumero,
              cnhValidade: b.cnhValidade,
              termosVersao: b.termosVersao,
              consentimentoLgpdEm: new Date(),
            },
          });
          await registrarAuditoria(tx, ctx.audit, {
            acao: 'CLIENTE_CADASTRADO_PAINEL',
            entidade: 'User',
            entidadeId: u.id,
            depois: { termosVersao: b.termosVersao, consentimentoPresencial: true, enviarAcesso: b.enviarAcesso },
          });
          return u;
        });
      } catch (err) {
        if (isUniqueViolation(err)) throw new ConflictError('Já existe cliente com este e-mail ou CPF', 'CLIENTE_DUPLICADO');
        throw err;
      }
      await avisarEquipe(ctx.db, app, {
        tenantId: ctx.tenantId,
        tipo: 'CLIENTE_NOVO',
        severidade: 'INFO',
        mensagem: `Cliente cadastrado no balcão: ${user.nome} (por ${req.user.nome}).`,
        dados: { clienteId: user.id },
        link: `/painel/clientes/${user.id}`,
        autorId: ctx.userId,
        titulo: 'Novo cliente',
      });
      const linkAcesso = b.enviarAcesso ? await enviarPrimeiroAcesso(user) : linkDefinirSenha(app, gerarTokenSenha(app, user, VALIDADE_PRIMEIRO_ACESSO));
      return reply.status(201).send({ id: user.id, acessoEnviado: b.enviarAcesso, linkAcesso });
    },
  );

  app.post(
    '/:id/enviar-acesso',
    {
      preHandler: cadastrar,
      config: { rateLimit: { max: 5, timeWindow: '1 minute' } },
      schema: {
        tags,
        summary: 'Reenviar ao cliente o link para criar/redefinir a senha do app. `linkAcesso` só volta enquanto o cliente cadastrado no painel não criou a senha',
        security,
        params: idParamSchema,
        response: { 202: respostaAcesso, ...erros },
      },
    },
    async (req, reply) => {
      const ctx = requestContext(req);
      const user = await ctx.db.user.findFirst({ where: { id: req.params.id, tenantId: ctx.tenantId, role: 'CLIENTE', deletedAt: null } });
      if (!user) throw new NotFoundError('Cliente');
      if (!user.ativo) throw new BusinessRuleError('Cliente inativo', 'CLIENTE_INATIVO');
      const link = await enviarPrimeiroAcesso(user);
      const mostrar = await aguardandoPrimeiraSenha(ctx.tenantId, user.id);
      await registrarAuditoria(ctx.db, ctx.audit, { acao: 'ACESSO_CLIENTE_ENVIADO', entidade: 'User', entidadeId: user.id, depois: { linkMostradoAEquipe: mostrar } });
      return reply.status(202).send({ ok: true as const, linkAcesso: mostrar ? link : null });
    },
  );

  app.delete(
    '/:id',
    {
      preHandler: app.requirePermission('clientes.excluir'),
      schema: {
        tags,
        summary: 'Excluir cliente: apaga os dados pessoais e os documentos (anonimização LGPD). Locações, pagamentos e contratos ficam no financeiro, sem o nome. Recusado com locação em andamento, reserva ativa ou cobrança em aberto. Auditado',
        security,
        params: idParamSchema,
        body: z.object({ confirmar: z.literal(true) }),
        response: { 200: z.object({ ok: z.literal(true) }), ...erros },
      },
    },
    async (req) => {
      const ctx = requestContext(req);
      await excluirCliente(ctx, req.params.id);
      return { ok: true as const };
    },
  );

  async function excluirCliente(ctx: ReturnType<typeof requestContext>, id: string) {
    const user = await ctx.db.user.findFirst({ where: { id, tenantId: ctx.tenantId, role: 'CLIENTE', deletedAt: null }, select: { id: true } });
    if (!user) throw new NotFoundError('Cliente');
    await new LgpdService(app.prisma).anonimizar(ctx.tenantId, user.id, ctx.audit, app.storage, true);
  }

  app.post(
    '/excluir-lote',
    {
      preHandler: app.requirePermission('clientes.excluir'),
      schema: {
        tags,
        summary: 'Excluir vários clientes de uma vez (anonimização LGPD de cada um). Os que têm locação em andamento, reserva ativa ou cobrança em aberto voltam recusados, com o motivo. Até 100 por vez. Auditado',
        security,
        body: exclusaoLoteSchema,
        response: { 200: resultadoExclusaoLoteSchema, ...erros },
      },
    },
    async (req) => {
      const ctx = requestContext(req);
      return excluirEmLote(req.body.ids, (id) => excluirCliente(ctx, id));
    },
  );

  app.post(
    '/:id/senha',
    {
      preHandler: app.requirePermission('clientes.trocar_senha'),
      config: { rateLimit: { max: 10, timeWindow: '1 minute' } },
      schema: {
        tags,
        summary: 'Definir uma nova senha para o cliente (no balcão). Links de criar/redefinir senha anteriores param de valer. Auditado, sem a senha',
        security,
        params: idParamSchema,
        body: z.object({ novaSenha: senhaSchema }),
        response: { 200: z.object({ ok: z.literal(true) }), ...erros },
      },
    },
    async (req) => {
      const ctx = requestContext(req);
      const user = await ctx.db.user.findFirst({ where: { id: req.params.id, tenantId: ctx.tenantId, role: 'CLIENTE', deletedAt: null }, select: { id: true } });
      if (!user) throw new NotFoundError('Cliente');
      const senhaHash = await hashSenha(req.body.novaSenha);
      await ctx.db.$transaction(async (tx) => {
        await tx.user.update({ where: { id: user.id, tenantId: ctx.tenantId }, data: { senhaHash } });
        await registrarAuditoria(tx, ctx.audit, { acao: 'SENHA_CLIENTE_DEFINIDA', entidade: 'User', entidadeId: user.id });
      });
      return { ok: true as const };
    },
  );

  app.post(
    '/:id/documentos',
    {
      preHandler: cadastrar,
      schema: {
        tags,
        summary: 'Enviar documento do cliente pelo painel — multipart `file`, criptografado. SELFIE fica registrada como conferida em pessoa. Em cliente cadastrado no painel, SELFIE/CNH/RG_FRENTE aprova o KYC',
        security,
        consumes: ['multipart/form-data'],
        params: idParamSchema,
        querystring: z.object({ tipo: documentoTipoSchema }),
        response: { 201: z.object({ id: z.string(), tipo: z.string(), kycAprovado: z.boolean() }), ...erros },
      },
    },
    async (req, reply) => {
      const ctx = requestContext(req);
      const cliente = await ctx.db.user.findFirst({ where: { id: req.params.id, tenantId: ctx.tenantId, role: 'CLIENTE', deletedAt: null }, select: { id: true, clienteProfile: { select: { id: true, statusKyc: true, listaRestritiva: true } } } });
      if (!cliente) throw new NotFoundError('Cliente');
      const file = await req.file();
      if (!file) throw new ValidationError('Envie o arquivo no campo `file`');
      if (!TIPOS_PERMITIDOS.includes(file.mimetype)) throw new ValidationError(`Tipo não permitido: ${file.mimetype}`);
      const buffer = await file.toBuffer();
      const key = gerarStorageKey(ctx.tenantId, `documentos/${cliente.id}`, file.mimetype) + '.enc';
      await app.storage.put(key, app.cipher.encrypt(buffer), 'application/octet-stream');
      const conferencia: ConferenciaPresencial | null =
        req.query.tipo === 'SELFIE' ? { versao: 'presencial-1', conferidoPorId: ctx.userId, conferidoPorNome: req.user.nome, conferidoEm: new Date().toISOString() } : null;
      const doc = await ctx.db.$transaction(async (tx) => {
        // Substitui o documento anterior do mesmo tipo.
        await tx.documento.updateMany({ where: { userId: cliente.id, tenantId: ctx.tenantId, tipo: req.query.tipo, deletedAt: null }, data: { deletedAt: new Date() } });
        const d = await tx.documento.create({
          data: { tenantId: ctx.tenantId, userId: cliente.id, tipo: req.query.tipo, storageKey: key, mimeType: file.mimetype, tamanhoBytes: buffer.length, hashSha256: sha256(buffer), criptografado: true, ...(conferencia ? { provaVida: conferencia } : {}) },
        });
        await registrarAuditoria(tx, ctx.audit, { acao: 'DOCUMENTO_ENVIADO_PAINEL', entidade: 'Documento', entidadeId: d.id, depois: { tipo: d.tipo, clienteId: cliente.id } });

        // Cadastro feito no balcão: documento de identidade conferido em pessoa aprova o KYC na hora.
        const perfil = cliente.clienteProfile;
        let kycAprovado = false;
        if (perfil && isDocumentoIdentidade(d.tipo) && (perfil.statusKyc === 'PENDENTE' || perfil.statusKyc === 'EM_ANALISE') && !perfil.listaRestritiva) {
          const doPainel = await tx.auditLog.count({ where: { tenantId: ctx.tenantId, entidade: 'User', entidadeId: cliente.id, acao: 'CLIENTE_CADASTRADO_PAINEL' } });
          if (doPainel) {
            await tx.clienteProfile.update({
              where: { id: perfil.id, tenantId: ctx.tenantId },
              data: { statusKyc: 'APROVADO', motivoReprovacao: null, analisadoPorId: ctx.userId, analisadoEm: new Date() },
            });
            await registrarAuditoria(tx, ctx.audit, {
              acao: 'KYC_APROVADO',
              entidade: 'ClienteProfile',
              entidadeId: perfil.id,
              antes: { statusKyc: perfil.statusKyc },
              depois: { statusKyc: 'APROVADO', origem: 'CADASTRO_PAINEL', documento: d.tipo, documentoId: d.id },
            });
            kycAprovado = true;
          }
        }
        return { ...d, kycAprovado };
      });
      return reply.status(201).send({ id: doc.id, tipo: doc.tipo, kycAprovado: doc.kycAprovado });
    },
  );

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
        ? { OR: [{ nome: { contains: q.busca, mode: 'insensitive' as const } }, { email: { contains: q.busca.toLowerCase() } }, { cpf: { contains: q.busca.replace(/\D/g, '') || q.busca } }, ...(q.busca.replace(/\D/g, '').length >= 4 ? [{ telefone: { contains: q.busca.replace(/\D/g, '') } }] : [])] }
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
        documentos: { where: { deletedAt: null }, select: { id: true, tipo: true, mimeType: true, tamanhoBytes: true, createdAt: true, provaVida: true } },
        locacoes: { where: { deletedAt: null }, orderBy: { createdAt: 'desc' }, take: 20, select: { id: true, status: true, statusPagamento: true, dataInicio: true, dataFim: true, valorCentavos: true, moto: { select: { nome: true, chassi: true, modelo: true, cor: true } } } },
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
      corpo: req.body.decisao === 'APROVADO' ? 'Você já pode alugar sua moto elétrica Mobloc.' : `Motivo: ${req.body.motivo}. Você pode refazer a selfie pelo app.`,
      canais: ['PUSH', 'EMAIL'],
    });
    return atualizado;
  });

  app.patch('/:id/lista-restritiva', { preHandler: app.requirePermission('clientes.lista_restritiva'), schema: { tags, summary: 'Incluir/remover da lista restritiva', security, params: idParamSchema, body: listaRestritivaSchema } }, async (req) => {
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
