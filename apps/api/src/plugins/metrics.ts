import fp from 'fastify-plugin';
import { timingSafeEqual } from 'node:crypto';
import { collectDefaultMetrics, Counter, Histogram, Registry } from 'prom-client';
import { UnauthorizedError } from '@/lib/errors';

/** Métricas Prometheus em GET /metrics (Bearer METRICS_TOKEN). Desligado se o token não estiver definido. */
export default fp(
  async (app) => {
    const token = app.env.METRICS_TOKEN;
    if (!token) return;
    const registry = new Registry();
    collectDefaultMetrics({ register: registry, prefix: 'mobloc_' });
    const requests = new Counter({ name: 'mobloc_http_requests_total', help: 'Requisições HTTP', labelNames: ['method', 'route', 'status'], registers: [registry] });
    const duration = new Histogram({ name: 'mobloc_http_request_duration_seconds', help: 'Duração das requisições', labelNames: ['method', 'route'], buckets: [0.01, 0.05, 0.1, 0.3, 1, 3, 10], registers: [registry] });
    const telemetria = new Counter({ name: 'mobloc_telemetria_posicoes_total', help: 'Posições recebidas do rastreador', registers: [registry] });
    const alertas = new Counter({ name: 'mobloc_alertas_total', help: 'Alertas gerados', labelNames: ['tipo'], registers: [registry] });
    const pagamentos = new Counter({ name: 'mobloc_pagamentos_confirmados_total', help: 'Pagamentos confirmados', registers: [registry] });
    app.events.on('moto.telemetria', () => telemetria.inc());
    app.events.on('alerta.criado', (e) => alertas.inc({ tipo: e.tipo }));
    app.events.on('pagamento.confirmado', () => pagamentos.inc());

    app.addHook('onResponse', async (req, reply) => {
      const route = req.routeOptions.url ?? 'desconhecida';
      requests.inc({ method: req.method, route, status: String(reply.statusCode) });
      duration.observe({ method: req.method, route }, reply.elapsedTime / 1000);
    });

    app.get('/metrics', { schema: { hide: true } }, async (req, reply) => {
      const recebido = Buffer.from(String(req.headers.authorization ?? '').replace(/^Bearer /, ''));
      const esperado = Buffer.from(token);
      if (recebido.length !== esperado.length || !timingSafeEqual(recebido, esperado)) throw new UnauthorizedError();
      return reply.type(registry.contentType).send(await registry.metrics());
    });
  },
  { name: 'metrics', dependencies: ['context'] },
);
