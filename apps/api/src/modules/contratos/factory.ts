import type { FastifyInstance } from 'fastify';
import { ContratoService } from './service';

/** ContratoService com o provedor de assinatura da empresa (painel → Integrações, ou .env) ou assinatura interna. */
export function criarContratoService(app: FastifyInstance) {
  return new ContratoService(app.prisma, app.storage, {
    provider: app.signature,
    autenticacao: app.env.CLICKSIGN_AUTH,
    prazoDias: app.env.CLICKSIGN_PRAZO_DIAS,
    notifier: app.notifier,
    events: app.events,
    log: app.log,
    porEmpresa: (tenantId) => app.integracoes.assinatura(tenantId),
  });
}
