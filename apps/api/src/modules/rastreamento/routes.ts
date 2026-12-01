import type { FastifyPluginAsyncZod } from 'fastify-type-provider-zod';
import { z } from 'zod';
import { idParamSchema, ROLES_INTERNOS, rotaQuerySchema } from '@mobloc/shared';
import { requestContext } from '@/lib/request-context';
import { security } from '@/lib/route-schemas';
import { decimalToNumber } from '@/lib/prisma';
import { NotFoundError, ValidationError } from '@/lib/errors';

/** Mapa da frota, histórico de rotas e log de comandos. */
export const rastreamentoRoutes: FastifyPluginAsyncZod = async (app) => {
  const tags = ['Rastreamento'];
  const interno = app.requireRole(...ROLES_INTERNOS);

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
    for (let i = 1; i < pontos.length; i++) km += haversineKm(Number(pontos[i - 1]!.lat), Number(pontos[i - 1]!.lng), Number(pontos[i]!.lat), Number(pontos[i]!.lng));
    return { kmPercorridos: Math.round(km * 10) / 10, pontos: pontos.map((p) => ({ ...p, lat: Number(p.lat), lng: Number(p.lng) })) };
  });

  app.get('/comandos', { preHandler: interno, schema: { tags, summary: 'Log de comandos de bloqueio/desbloqueio e respostas', security, querystring: z.object({ motoId: z.string().optional(), status: z.enum(['ENVIADO', 'CONFIRMADO', 'FALHOU', 'AGENDADO']).optional() }) } }, async (req) => {
    const { db, tenantId } = requestContext(req);
    return db.comandoRastreador.findMany({
      where: { tenantId, ...(req.query.motoId ? { motoId: req.query.motoId } : {}), ...(req.query.status ? { status: req.query.status } : {}) },
      include: { moto: { select: { chassi: true } }, usuario: { select: { nome: true } } },
      orderBy: { criadoEm: 'desc' },
      take: 300,
    });
  });
};

function haversineKm(lat1: number, lng1: number, lat2: number, lng2: number) {
  const R = 6371;
  const dLat = ((lat2 - lat1) * Math.PI) / 180;
  const dLng = ((lng2 - lng1) * Math.PI) / 180;
  const a = Math.sin(dLat / 2) ** 2 + Math.cos((lat1 * Math.PI) / 180) * Math.cos((lat2 * Math.PI) / 180) * Math.sin(dLng / 2) ** 2;
  return 2 * R * Math.asin(Math.sqrt(a));
}
