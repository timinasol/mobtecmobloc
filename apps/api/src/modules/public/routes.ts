import type { FastifyPluginAsyncZod } from 'fastify-type-provider-zod';
import { z } from 'zod';
import { NotFoundError } from '@/lib/errors';

/** Dados públicos (site institucional): somente informações comerciais, sem dados pessoais. */
export const publicRoutes: FastifyPluginAsyncZod = async (app) => {
  app.get(
    '/:slug/planos',
    {
      config: { rateLimit: { max: 60, timeWindow: '1 minute' } },
      schema: {
        tags: ['Público'],
        summary: 'Planos ativos de uma empresa (site institucional)',
        params: z.object({ slug: z.string() }),
        response: { 200: z.array(z.object({ id: z.string(), nome: z.string(), tipo: z.string(), duracaoDias: z.number(), duracaoHoras: z.number().nullable(), valorCentavos: z.number(), caucaoCentavos: z.number(), franquiaKm: z.number().nullable() })) },
      },
    },
    async (req) => {
      const tenant = await app.prisma.tenant.findUnique({ where: { slug: req.params.slug } });
      if (!tenant?.ativo) throw new NotFoundError('Empresa');
      return app.prisma.plano.findMany({
        where: { tenantId: tenant.id, ativo: true, deletedAt: null },
        select: { id: true, nome: true, tipo: true, duracaoDias: true, duracaoHoras: true, valorCentavos: true, caucaoCentavos: true, franquiaKm: true },
        orderBy: { duracaoDias: 'asc' },
      });
    },
  );
};
