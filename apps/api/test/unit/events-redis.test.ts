import { describe, expect, it } from 'vitest';
import { EventEmitter } from 'node:events';
import type { Redis } from 'ioredis';
import { EventBus } from '@/lib/events';
import { CANAL_EVENTOS, publicarEventosNoRedis, receberEventosDoRedis } from '@/lib/events-redis';

/** Redis de mentira: publish entrega a quem assinou o canal. */
function redisFalso() {
  const sub = new EventEmitter() as EventEmitter & { subscribe: (c: string) => Promise<number>; unsubscribe: () => Promise<number>; disconnect: () => void };
  const canais = new Set<string>();
  sub.subscribe = async (c: string) => (canais.add(c), 1);
  sub.unsubscribe = async () => 0;
  sub.disconnect = () => undefined;
  const pub = { publish: async (c: string, m: string) => (canais.has(c) && sub.emit('message', c, m), 1) };
  return { pub, sub };
}

describe('ponte de eventos worker → API', () => {
  it('alerta criado no worker chega ao EventBus da API', async () => {
    const { pub, sub } = redisFalso();
    const worker = new EventBus();
    const api = new EventBus();
    const recebidos: unknown[] = [];
    api.on('alerta.criado', (e) => recebidos.push(e));
    await receberEventosDoRedis(api, sub as unknown as Redis);
    publicarEventosNoRedis(worker, pub);
    worker.emit('alerta.criado', { tenantId: 't1', alertaId: 'a1', tipo: 'INADIMPLENCIA', motoId: null, mensagem: 'Atraso', severidade: 'ATENCAO' });
    await new Promise((r) => setTimeout(r, 0));
    expect(recebidos).toEqual([{ tenantId: 't1', alertaId: 'a1', tipo: 'INADIMPLENCIA', motoId: null, mensagem: 'Atraso', severidade: 'ATENCAO' }]);
  });

  it('ignora eventos fora da lista e mensagens ilegíveis', async () => {
    const { sub } = redisFalso();
    const api = new EventBus();
    let n = 0;
    api.on('moto.telemetria', () => n++);
    const erros: unknown[] = [];
    await receberEventosDoRedis(api, sub as unknown as Redis, (e) => erros.push(e));
    sub.emit('message', CANAL_EVENTOS, JSON.stringify({ evento: 'moto.telemetria', payload: {} }));
    sub.emit('message', CANAL_EVENTOS, '{quebrado');
    expect(n).toBe(0);
    expect(erros).toHaveLength(1);
  });
});
