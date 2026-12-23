import { motoParaCliente } from './moto-cliente';
import type { FastifyPluginAsyncZod } from 'fastify-type-provider-zod';
import { z } from 'zod';
import { booleanoQuery, calcularProgressoLocacao, documentoTipoSchema, isCpfValido, lerConfiguracoesTenant, perfilUpdateSchema, provaVidaSchema, Role, type ProvaVida } from '@mobloc/shared';
import { requestContext } from '@/lib/request-context';
import { erros, security } from '@/lib/route-schemas';
import { BusinessRuleError, NotFoundError, ValidationError } from '@/lib/errors';
import { sha256 } from '@/lib/crypto';
import { gerarStorageKey, TIPOS_PERMITIDOS } from '@/lib/storage-keys';
import { registrarAuditoria } from '@/modules/audit/audit.service';
import { LgpdService } from './lgpd.service';
import { vapidDoEnv } from '@/integrations/notification';
import { avisarEquipe } from '@/modules/alertas/equipe';

/** Rotas do próprio cliente (webapp em /app). */
export const meRoutes: FastifyPluginAsyncZod = async (app) => {
  const tags = ['App do cliente'];
  const cliente = app.requireRole(Role.CLIENTE);
  const qualquer = app.authenticate;

  app.get('/', { preHandler: qualquer, schema: { tags, summary: 'Dados do usuário logado', security } }, async (req) => {
    const { db, userId, tenantId } = requestContext(req);
    const user = await db.user.findFirst({
      where: { id: userId, tenantId },
      select: {
        id: true,
        nome: true,
        email: true,
        cpf: true,
        telefone: true,
        role: true,
        tenantId: true,
        clienteProfile: {
          select: { statusKyc: true, motivoReprovacao: true, dataNascimento: true, cep: true, logradouro: true, numero: true, complemento: true, bairro: true, cidade: true, uf: true, cnhNumero: true, cnhValidade: true },
        },
        tenant: { select: { nome: true, slug: true } },
      },
    });
    if (!user) throw new NotFoundError('Usuário');
    return user;
  });

  app.patch('/', { preHandler: qualquer, schema: { tags, summary: 'Atualizar dados e endereço', security, body: perfilUpdateSchema } }, async (req) => {
    const { db, userId, tenantId } = requestContext(req);
    const { endereco, ...dados } = req.body;
    await db.user.update({ where: { id: userId, tenantId }, data: dados });
    if (endereco) await db.clienteProfile.updateMany({ where: { userId, tenantId }, data: endereco });
    return { ok: true };
  });

  // ─── Notificações do navegador (Web Push) ───
  const inscricaoSchema = z.object({
    endpoint: z.string().url().max(2000),
    keys: z.object({ p256dh: z.string().min(10).max(300), auth: z.string().min(4).max(100) }),
  });

  app.get('/push/config', { preHandler: cliente, schema: { tags, summary: 'Chave pública VAPID para o navegador se inscrever', security, response: { 200: z.object({ chavePublica: z.string() }) } } }, async () => ({
    chavePublica: vapidDoEnv(app.env).publica,
  }));

  app.post(
    '/push/inscricoes',
    { preHandler: cliente, schema: { tags, summary: 'Inscrever este aparelho nas notificações (PushSubscription do navegador)', security, body: inscricaoSchema, response: { 201: z.object({ ok: z.literal(true) }), ...erros } } },
    async (req, reply) => {
      const { userId, tenantId } = requestContext(req);
      const { endpoint, keys } = req.body;
      const userAgent = (req.headers['user-agent'] ?? '').slice(0, 300) || null;
      // O endpoint é único no mundo: se o aparelho trocou de conta, a inscrição passa para a conta atual.
      await app.prisma.inscricaoPush.upsert({
        where: { endpoint },
        create: { tenantId, userId, endpoint, p256dh: keys.p256dh, auth: keys.auth, userAgent },
        update: { tenantId, userId, p256dh: keys.p256dh, auth: keys.auth, userAgent },
      });
      return reply.code(201).send({ ok: true });
    },
  );

  app.delete(
    '/push/inscricoes',
    { preHandler: cliente, schema: { tags, summary: 'Cancelar as notificações deste aparelho', security, body: z.object({ endpoint: z.string().url().max(2000) }), response: { 200: z.object({ ok: z.literal(true) }) } } },
    async (req) => {
      const { db, userId, tenantId } = requestContext(req);
      await db.inscricaoPush.deleteMany({ where: { endpoint: req.body.endpoint, userId, tenantId } });
      return { ok: true as const };
    },
  );

  // ─── Documentos (KYC) ───
  app.get('/documentos', { preHandler: cliente, schema: { tags, summary: 'Meus documentos enviados', security } }, async (req) => {
    const { db, userId, tenantId } = requestContext(req);
    const docs = await db.documento.findMany({ where: { userId, tenantId, deletedAt: null }, select: { id: true, tipo: true, createdAt: true, tamanhoBytes: true, provaVida: true } });
    return docs.map(({ provaVida, ...d }) => ({ ...d, provaVidaOk: provaVida !== null }));
  });

  app.post(
    '/documentos',
    {
      preHandler: cliente,
      schema: { tags, summary: 'Enviar documento KYC — multipart `file`, armazenado criptografado. SELFIE exige `provaVida` (JSON do resumo da prova de vida feita no app)', security, consumes: ['multipart/form-data'], querystring: z.object({ tipo: documentoTipoSchema, provaVida: z.string().max(4000).optional() }), response: { 201: z.object({ id: z.string(), tipo: z.string() }), ...erros } },
    },
    async (req, reply) => {
      const ctx = requestContext(req);
      const provaVida = req.query.tipo === 'SELFIE' ? lerProvaVida(req.query.provaVida) : null;
      const file = await req.file();
      if (!file) throw new ValidationError('Envie o arquivo no campo `file`');
      if (!TIPOS_PERMITIDOS.includes(file.mimetype)) throw new ValidationError(`Tipo não permitido: ${file.mimetype}`);
      const buffer = await file.toBuffer();
      const key = gerarStorageKey(ctx.tenantId, `documentos/${ctx.userId}`, file.mimetype) + '.enc';
      await app.storage.put(key, app.cipher.encrypt(buffer), 'application/octet-stream');
      // Substitui o documento anterior do mesmo tipo.
      await ctx.db.documento.updateMany({ where: { userId: ctx.userId, tenantId: ctx.tenantId, tipo: req.query.tipo, deletedAt: null }, data: { deletedAt: new Date() } });
      const doc = await ctx.db.documento.create({
        data: { tenantId: ctx.tenantId, userId: ctx.userId, tipo: req.query.tipo, storageKey: key, mimeType: file.mimetype, tamanhoBytes: buffer.length, hashSha256: sha256(buffer), criptografado: true, ...(provaVida ? { provaVida } : {}) },
      });
      return reply.status(201).send({ id: doc.id, tipo: doc.tipo });
    },
  );

  app.post('/kyc/enviar', { preHandler: cliente, schema: { tags, summary: 'Enviar cadastro (exige selfie com prova de vida). Com todas as verificações ok e kycAutomaticoApp ligado, aprova na hora; senão vai para análise', security } }, async (req) => {
    const ctx = requestContext(req);
    const selfie = await ctx.db.documento.findFirst({ where: { userId: ctx.userId, tenantId: ctx.tenantId, tipo: 'SELFIE', deletedAt: null }, select: { provaVida: true } });
    if (!selfie) throw new BusinessRuleError('Tire a selfie de verificação no app', 'DOCUMENTOS_PENDENTES', { faltando: ['SELFIE'] });
    if (selfie.provaVida === null) throw new BusinessRuleError('Refaça a selfie pelo app: ela precisa da prova de vida', 'SELFIE_SEM_PROVA_DE_VIDA');
    const perfil = await ctx.db.clienteProfile.findFirst({ where: { userId: ctx.userId, tenantId: ctx.tenantId } });
    if (!perfil) throw new NotFoundError('Perfil');
    if (perfil.statusKyc === 'APROVADO') return { statusKyc: 'APROVADO' };

    // Aprovação automática: cadastro feito pelo app que passou por todas as verificações.
    // Quem já foi reprovado pela equipe ou está na lista restritiva continua indo para análise manual.
    const [tenant, usuario] = await Promise.all([
      ctx.db.tenant.findFirst({ where: { id: ctx.tenantId }, select: { configuracoes: true } }),
      ctx.db.user.findFirst({ where: { id: ctx.userId, tenantId: ctx.tenantId }, select: { cpf: true, email: true, telefone: true } }),
    ]);
    const verificacoes = {
      provaVidaNoApp: provaVidaSchema.safeParse(selfie.provaVida).success,
      cpfValido: !!usuario?.cpf && isCpfValido(usuario.cpf),
      consentimentoLgpd: perfil.consentimentoLgpdEm !== null,
      contato: !!usuario?.email && !!usuario.telefone,
      foraDaListaRestritiva: !perfil.listaRestritiva,
      semReprovacaoAnterior: perfil.statusKyc !== 'REPROVADO',
    };
    const automatico = lerConfiguracoesTenant(tenant?.configuracoes).kycAutomaticoApp && Object.values(verificacoes).every(Boolean);
    if (automatico) {
      await ctx.db.clienteProfile.update({ where: { id: perfil.id, tenantId: ctx.tenantId }, data: { statusKyc: 'APROVADO', motivoReprovacao: null, analisadoEm: new Date() } });
      await registrarAuditoria(ctx.db, ctx.audit, {
        acao: 'KYC_APROVADO', entidade: 'ClienteProfile', entidadeId: perfil.id,
        antes: { statusKyc: perfil.statusKyc }, depois: { statusKyc: 'APROVADO', origem: 'APP_AUTOMATICO', verificacoes },
      });
      await avisarEquipe(ctx.db, app, {
        tenantId: ctx.tenantId,
        tipo: 'CLIENTE_NOVO',
        severidade: 'INFO',
        mensagem: `${req.user.nome} concluiu o cadastro com selfie e prova de vida e foi aprovado automaticamente.`,
        dados: { clienteId: ctx.userId },
        link: `/painel/clientes/${ctx.userId}`,
        perfis: ['ADMIN', 'ATENDIMENTO'],
        titulo: 'Novo cliente aprovado pelo app',
        chaveDedupe: `kyc:${perfil.id}:${Date.now()}`,
      });
      return { statusKyc: 'APROVADO' };
    }

    await ctx.db.clienteProfile.update({ where: { id: perfil.id, tenantId: ctx.tenantId }, data: { statusKyc: 'EM_ANALISE', motivoReprovacao: null } });
    await registrarAuditoria(ctx.db, ctx.audit, { acao: 'KYC_ENVIADO', entidade: 'ClienteProfile', entidadeId: perfil.id, depois: { verificacoes } });
    await avisarEquipe(ctx.db, app, {
      tenantId: ctx.tenantId,
      tipo: 'KYC_PENDENTE',
      severidade: 'ATENCAO',
      mensagem: `Cadastro para aprovar: ${req.user.nome} enviou a selfie com prova de vida. Confira na ficha do cliente.`,
      dados: { clienteId: ctx.userId },
      link: `/painel/clientes/${ctx.userId}`,
      perfis: ['ADMIN', 'ATENDIMENTO'],
      titulo: 'Novo cadastro para análise',
      chaveDedupe: `kyc:${perfil.id}:${Date.now()}`,
    });
    return { statusKyc: 'EM_ANALISE' };
  });

  // ─── Minha moto ───
  app.get('/locacao-atual', { preHandler: cliente, schema: { tags, summary: 'Minha moto: locação vigente, bateria, plano e barra de vida útil', security } }, async (req) => {
    const { db, userId, tenantId } = requestContext(req);
    const loc = await db.locacao.findFirst({
      where: { clienteId: userId, tenantId, deletedAt: null, status: { in: ['PENDENTE_ASSINATURA', 'PENDENTE_VISTORIA', 'AGUARDANDO_CHECKIN', 'ATIVA', 'VENCIDA'] }, locacaoOrigemId: null },
      orderBy: { dataInicio: 'desc' },
      include: {
        plano: { select: { nome: true, tipo: true, duracaoDias: true, duracaoHoras: true, valorCentavos: true } },
        moto: { select: { id: true, cor: true, bateriaAtual: true, bloqueada: true, status: true, autonomiaKm: true, fotos: true, ultimaComunicacaoEm: true, pontoRetirada: { select: { nome: true, endereco: true, lat: true, lng: true, telefone: true, horario: true } } } },
        renovacoes: { where: { status: { not: 'CANCELADA' } }, select: { id: true, dataInicio: true, dataFim: true, status: true, statusPagamento: true, pagamentos: { where: { status: { in: ['PENDENTE', 'ATRASADO'] } }, orderBy: { vencimento: 'asc' } }, contratos: { select: { id: true, tipo: true, status: true } } } },
        pagamentos: { where: { status: { in: ['PENDENTE', 'ATRASADO'] } }, orderBy: { vencimento: 'asc' } },
        contratos: { select: { id: true, tipo: true, status: true } },
      },
    });
    // Considera renovações para o fim efetivo da locação.
    if (!loc) {
      const renovacao = await db.locacao.findFirst({
        where: { clienteId: userId, tenantId, deletedAt: null, status: { in: ['ATIVA', 'VENCIDA', 'PENDENTE_ASSINATURA'] } },
        orderBy: { dataInicio: 'desc' },
        include: { plano: true, moto: { select: { id: true, cor: true, bateriaAtual: true, bloqueada: true, status: true, autonomiaKm: true, fotos: true, ultimaComunicacaoEm: true, pontoRetirada: { select: { nome: true, endereco: true, lat: true, lng: true, telefone: true, horario: true } } } }, pagamentos: { where: { status: { in: ['PENDENTE', 'ATRASADO'] } } }, contratos: { select: { id: true, tipo: true, status: true } } },
      });
      if (!renovacao) {
        // Sem locação: mostra a reserva em andamento (moto separada, pagamento e onde retirar).
        const reserva = await db.reserva.findFirst({
          where: { clienteId: userId, tenantId, status: { in: ['AGUARDANDO_PAGAMENTO', 'CONFIRMADA'] } },
          orderBy: { createdAt: 'desc' },
          select: {
            id: true, status: true, expiraEm: true, planoId: true, createdAt: true, peloApp: true,
            moto: { select: { cor: true, bateriaAtual: true, autonomiaKm: true, pontoRetirada: { select: { nome: true, endereco: true, lat: true, lng: true, telefone: true, horario: true } } } },
            pagamentos: { where: { status: { in: ['PENDENTE', 'ATRASADO', 'PAGO'] } }, select: { id: true, status: true, valorCentavos: true, vencimento: true } },
          },
        });
        if (!reserva) return { locacao: null, reserva: null };
        const { planoId, createdAt, ...r } = reserva;
        const plano = await db.plano.findFirst({ where: { id: planoId, tenantId }, select: { nome: true, valorCentavos: true, caucaoCentavos: true } });
        // Início do prazo atual, para a contagem regressiva do app: pagamento (criação da reserva) ou retirada (confirmação).
        let prazoInicio = createdAt;
        if (r.status === 'CONFIRMADA' && !r.peloApp) {
          const t = await db.tenant.findFirst({ where: { id: tenantId }, select: { configuracoes: true } });
          const inicio = new Date(r.expiraEm.getTime() - lerConfiguracoesTenant(t?.configuracoes).reservaHoras * 3_600_000);
          prazoInicio = inicio > createdAt ? inicio : createdAt;
        }
        return { locacao: null, reserva: { ...r, moto: motoParaCliente(r.moto), plano, prazoInicio } };
      }
      return { locacao: { ...renovacao, moto: motoParaCliente(renovacao.moto) }, progresso: calcularProgressoLocacao(renovacao.dataInicio, renovacao.dataFim) };
    }
    const fimEfetivo = loc.renovacoes.filter((r) => r.status === 'ATIVA').reduce((d, r) => (r.dataFim > d ? r.dataFim : d), loc.dataFim);
    const progresso = calcularProgressoLocacao(loc.dataInicio, fimEfetivo);
    const pendentes = loc.pagamentos;
    const situacao = loc.status === 'AGUARDANDO_CHECKIN' ? 'AGUARDANDO_CHECKIN' : loc.moto.bloqueada ? 'BLOQUEADA' : pendentes.some((p) => p.status === 'ATRASADO') ? 'ATRASADA' : progresso.vencendo ? 'VENCENDO' : loc.status === 'ATIVA' ? 'ATIVA' : loc.status;
    // Faturas e aditivos da renovação aparecem junto: a renovação só vale com o pagamento confirmado.
    const { renovacoes, ...base } = loc;
    const locacao = {
      ...base,
      moto: motoParaCliente(base.moto),
      dataFimEfetiva: fimEfetivo,
      renovacoes: renovacoes.map(({ pagamentos: _p, contratos: _c, ...r }) => r),
      pagamentos: [...loc.pagamentos, ...renovacoes.flatMap((r) => r.pagamentos)],
      contratos: [...loc.contratos, ...renovacoes.flatMap((r) => r.contratos)],
    };
    const renovacaoPendente = renovacoes.find((r) => r.status === 'PENDENTE_ASSINATURA' || r.status === 'PENDENTE_PAGAMENTO');
    return { locacao, progresso, situacao, renovacaoPendente: renovacaoPendente ? { id: renovacaoPendente.id, status: renovacaoPendente.status, dataFim: renovacaoPendente.dataFim } : null };
  });

  app.get('/locacoes', { preHandler: cliente, schema: { tags, summary: 'Histórico de locações', security } }, async (req) => {
    const { db, userId, tenantId } = requestContext(req);
    const lista = await db.locacao.findMany({ where: { clienteId: userId, tenantId, deletedAt: null }, orderBy: { createdAt: 'desc' }, include: { plano: { select: { nome: true } }, moto: { select: { cor: true } } } });
    return lista.map((l) => ({ ...l, moto: motoParaCliente(l.moto) }));
  });

  app.get('/vistorias', { preHandler: cliente, schema: { tags, summary: 'Minhas vistorias (entrega/devolução) com fotos e checklist', security } }, async (req) => {
    const { db, userId, tenantId } = requestContext(req);
    const vistorias = await db.vistoria.findMany({ where: { tenantId, deletedAt: null, locacao: { clienteId: userId } }, include: { fotos: true, avarias: true }, orderBy: { realizadaEm: 'desc' } });
    return Promise.all(
      // Chassi conferido é dado interno da vistoria: o cliente vê fotos, checklist, km, bateria e avarias.
      vistorias.map(async ({ chassiConferido: _chassi, ...v }) => ({ ...v, fotos: await Promise.all(v.fotos.filter((f) => f.posicao !== 'CHASSI').map(async (f) => ({ ...f, url: f.storageKey ? await app.storage.signedUrl(f.storageKey) : f.url }))) })),
    );
  });

  // ─── Notificações ───
  app.get('/notificacoes', { preHandler: qualquer, schema: { tags, summary: 'Minhas notificações', security, querystring: z.object({ naoLidas: booleanoQuery.default(false) }) } }, async (req) => {
    const { db, userId, tenantId } = requestContext(req);
    return db.notificacao.findMany({ where: { userId, tenantId, ...(req.query.naoLidas ? { lidaEm: null } : {}) }, orderBy: { criadaEm: 'desc' }, take: 100 });
  });

  app.post('/notificacoes/lidas', { preHandler: qualquer, schema: { tags, summary: 'Marcar notificações como lidas', security, body: z.object({ ids: z.array(z.string()).optional() }) } }, async (req) => {
    const { db, userId, tenantId } = requestContext(req);
    const r = await db.notificacao.updateMany({ where: { userId, tenantId, lidaEm: null, ...(req.body.ids ? { id: { in: req.body.ids } } : {}) }, data: { lidaEm: new Date() } });
    return { atualizadas: r.count };
  });

  // ─── LGPD ───
  const lgpd = new LgpdService(app.prisma);
  app.get('/lgpd/exportar', { preHandler: cliente, schema: { tags, summary: 'Exportar meus dados pessoais (LGPD art. 18)', security } }, async (req, reply) => {
    const ctx = requestContext(req);
    const dados = await lgpd.exportar(ctx.tenantId, ctx.userId);
    await registrarAuditoria(ctx.db, ctx.audit, { acao: 'LGPD_EXPORTACAO', entidade: 'User', entidadeId: ctx.userId });
    return reply.header('Content-Disposition', 'attachment; filename="meus-dados-mobloc.json"').send(dados);
  });

  app.delete('/', { preHandler: cliente, schema: { tags, summary: 'Excluir minha conta (anonimização LGPD)', security, body: z.object({ confirmar: z.literal(true) }) } }, async (req) => {
    const ctx = requestContext(req);
    await lgpd.anonimizar(ctx.tenantId, ctx.userId, ctx.audit, app.storage);
    return { ok: true };
  });
};

/** Valida o resumo da prova de vida enviado com a selfie (JSON na querystring). */
function lerProvaVida(bruto: string | undefined): ProvaVida {
  if (!bruto) throw new ValidationError('A selfie precisa ser tirada pelo app, com a prova de vida');
  let json: unknown;
  try {
    json = JSON.parse(bruto);
  } catch {
    throw new ValidationError('Prova de vida inválida');
  }
  const r = provaVidaSchema.safeParse(json);
  if (!r.success) throw new ValidationError('Prova de vida inválida', r.error.flatten());
  return r.data;
}
