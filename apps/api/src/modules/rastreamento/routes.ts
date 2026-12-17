import type { FastifyPluginAsyncZod } from 'fastify-type-provider-zod';
import { z } from 'zod';
import { avaliarDevolucao, distanciaKm, idParamSchema, lerConfiguracoesTenant, rotaQuerySchema } from '@mobloc/shared';
import { requestContext } from '@/lib/request-context';
import { security } from '@/lib/route-schemas';
import { decimalToNumber } from '@/lib/prisma';
import { NotFoundError, ValidationError } from '@/lib/errors';

/** Mapa da frota, histórico de rotas e log de comandos. */
export const rastreamentoRoutes: FastifyPluginAsyncZod = async (app) => {
  const tags = ['Rastreamento'];
  const interno = app.requirePermission('rastreamento.ver');

  app.get('/frota', { preHandler: interno, schema: { tags, summary: 'Posição atual de toda a frota (mapa em tempo real)', security } }, async (req) => {
    const { db, tenantId } = requestContext(req);
    const motos = await db.moto.findMany({
      where: { tenantId, deletedAt: null },
      select: { id: true, chassi: true, modelo: true, cor: true, status: true, bloqueada: true, bateriaAtual: true, ignicao: true, velocidadeKmh: true, ultimaLat: true, ultimaLng: true, ultimaComunicacaoEm: true, imeiRastreador: true },
    });
    const limiteOnline = Date.now() - 30 * 60_000;
    return motos.map((m) => ({ ...m, ultimaLat: decimalToNumber(m.ultimaLat), ultimaLng: decimalToNumber(m.ultimaLng), online: !!m.ultimaComunicacaoEm && m.ultimaComunicacaoEm.getTime() > limiteOnline }));
  });

  app.get('/motos/:id/rota', { preHandler: interno, schema: { tags, summary: 'Histórico de rota por período (máx. 7 dias)', security, params: idParamSchema, querystring: rotaQuerySchema } }, async (req) => {
    const { db, tenantId } = requestContext(req);
    if (req.query.ate.getTime() - req.query.de.getTime() > 7 * 86_400_000) throw new ValidationError('Período máximo de 7 dias');
    const moto = await db.moto.findFirst({ where: { id: req.params.id, tenantId }, select: { id: true } });
    if (!moto) throw new NotFoundError('Moto');
    const pontos = await db.logRastreamento.findMany({
      where: { motoId: moto.id, tenantId, fixTime: { gte: req.query.de, lte: req.query.ate } },
      select: { lat: true, lng: true, velocidadeKmh: true, ignicao: true, bateria: true, fixTime: true, eventoTipo: true },
      orderBy: { fixTime: 'asc' },
      take: 20_000,
    });
    let km = 0;
    for (let i = 1; i < pontos.length; i++) km += distanciaKm(Number(pontos[i - 1]!.lat), Number(pontos[i - 1]!.lng), Number(pontos[i]!.lat), Number(pontos[i]!.lng));
    return { kmPercorridos: Math.round(km * 10) / 10, pontos: pontos.map((p) => ({ ...p, lat: Number(p.lat), lng: Number(p.lng) })) };
  });

  app.get(
    '/devolucoes',
    { preHandler: app.requirePermission('devolucoes.ver'), schema: { tags, summary: 'Rastreio de devolução: locações vencidas ou terminando (próximas 24 h) com distância, rumo e chegada estimada ao ponto', security } },
    async (req) => {
      const { db, tenantId } = requestContext(req);
      const agora = new Date();
      const cfg = lerConfiguracoesTenant((await db.tenant.findFirst({ where: { id: tenantId }, select: { configuracoes: true } }))?.configuracoes);
      const locacoes = await db.locacao.findMany({
        where: { tenantId, deletedAt: null, OR: [{ status: 'VENCIDA' }, { status: 'ATIVA', dataFim: { lte: new Date(agora.getTime() + 24 * 3_600_000) }, renovacoes: { none: { status: 'ATIVA' } } }] },
        include: {
          cliente: { select: { id: true, nome: true, telefone: true } },
          moto: { select: { id: true, nome: true, chassi: true, modelo: true, cor: true, bloqueada: true, bateriaAtual: true, ignicao: true, velocidadeKmh: true, ultimaLat: true, ultimaLng: true, ultimaComunicacaoEm: true, pontoRetirada: { select: { id: true, nome: true, endereco: true, lat: true, lng: true } } } },
          renovacoes: { where: { status: { in: ['PENDENTE_ASSINATURA', 'PENDENTE_PAGAMENTO'] } }, select: { id: true, status: true } },
        },
        take: 300,
      });
      const itens = await Promise.all(
        locacoes.map(async (l) => {
          const m = l.moto;
          const lat = decimalToNumber(m.ultimaLat);
          const lng = decimalToNumber(m.ultimaLng);
          // Posição de ~5 min antes, para saber se a moto aproxima ou afasta do ponto.
          const anterior = await db.logRastreamento.findFirst({ where: { tenantId, motoId: m.id, fixTime: { lte: new Date(agora.getTime() - 5 * 60_000), gte: new Date(agora.getTime() - 30 * 60_000) } }, orderBy: { fixTime: 'desc' }, select: { lat: true, lng: true } });
          const ponto = m.pontoRetirada ? { ...m.pontoRetirada, lat: Number(m.pontoRetirada.lat), lng: Number(m.pontoRetirada.lng) } : null;
          const avaliacao = avaliarDevolucao({
            agora,
            fim: l.dataFim,
            raioMetros: cfg.raioDevolucaoMetros,
            ponto,
            posicao: lat !== null && lng !== null ? { lat, lng, velocidadeKmh: m.velocidadeKmh, ignicao: m.ignicao, em: m.ultimaComunicacaoEm } : null,
            anterior: anterior ? { lat: Number(anterior.lat), lng: Number(anterior.lng) } : null,
          });
          return {
            locacaoId: l.id,
            status: l.status,
            fim: l.dataFim,
            renovacaoPendente: l.renovacoes[0]?.status ?? null,
            cliente: l.cliente,
            moto: { id: m.id, nome: m.nome, chassi: m.chassi, modelo: m.modelo, cor: m.cor, bloqueada: m.bloqueada, bateria: m.bateriaAtual, velocidadeKmh: m.velocidadeKmh, lat, lng, ultimaComunicacaoEm: m.ultimaComunicacaoEm },
            ponto,
            ...avaliacao,
          };
        }),
      );
      return itens.sort((a, b) => a.prioridade - b.prioridade || a.minutosParaFim - b.minutosParaFim);
    },
  );

  app.get('/comandos', { preHandler: interno, schema: { tags, summary: 'Log de comandos de bloqueio/desbloqueio e respostas', security, querystring: z.object({ motoId: z.string().optional(), status: z.enum(['ENVIADO', 'CONFIRMADO', 'FALHOU', 'AGENDADO']).optional() }) } }, async (req) => {
    const { db, tenantId } = requestContext(req);
    return db.comandoRastreador.findMany({
      where: { tenantId, ...(req.query.motoId ? { motoId: req.query.motoId } : {}), ...(req.query.status ? { status: req.query.status } : {}) },
      include: { moto: { select: { nome: true, cor: true, chassi: true } }, usuario: { select: { nome: true } } },
      orderBy: { criadoEm: 'desc' },
      take: 300,
    });
  });
};
