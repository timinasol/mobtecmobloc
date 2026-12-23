import type { Redis } from 'ioredis';
import type { DomainEvents, EventBus } from './events';

/**
 * Ponte de eventos entre processos. As rotinas (worker) rodam num processo separado da API; sem esta ponte,
 * alertas e pagamentos confirmados pelas rotinas nunca chegariam ao Socket.IO do painel.
 * O worker publica no Redis; a API assina e reemite no próprio EventBus.
 */
export const CANAL_EVENTOS = 'mobloc:eventos';
export const EVENTOS_ENTRE_PROCESSOS = ['alerta.criado', 'pagamento.confirmado', 'moto.atualizada', 'notificacao.criada', 'chamado.atualizado'] as const;
type Repassado = (typeof EVENTOS_ENTRE_PROCESSOS)[number];

/** Lado do worker: tudo o que interessa ao painel vai para o Redis. Devolve a função que desliga. */
export function publicarEventosNoRedis(bus: EventBus, redis: Pick<Redis, 'publish'>, onErro?: (err: unknown) => void): () => void {
  const offs = EVENTOS_ENTRE_PROCESSOS.map((evento) =>
    bus.on(evento, (payload) => {
      redis.publish(CANAL_EVENTOS, JSON.stringify({ evento, payload })).catch((err: unknown) => onErro?.(err));
    }),
  );
  return () => offs.forEach((off) => off());
}

/** Lado da API: reemite localmente o que o worker publicou. */
export async function receberEventosDoRedis(bus: EventBus, sub: Redis, onErro?: (err: unknown) => void): Promise<() => Promise<void>> {
  const permitidos = new Set<string>(EVENTOS_ENTRE_PROCESSOS);
  sub.on('message', (canal: string, texto: string) => {
    if (canal !== CANAL_EVENTOS) return;
    try {
      const { evento, payload } = JSON.parse(texto) as { evento: string; payload: unknown };
      if (permitidos.has(evento)) bus.emit(evento as Repassado, payload as DomainEvents[Repassado]);
    } catch (err) {
      onErro?.(err);
    }
  });
  await sub.subscribe(CANAL_EVENTOS);
  return async () => {
    await sub.unsubscribe(CANAL_EVENTOS).catch(() => undefined);
    sub.disconnect();
  };
}
