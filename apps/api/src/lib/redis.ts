import { Redis } from 'ioredis';

export function createRedis(url: string): Redis {
  return new Redis(url, {
    lazyConnect: true,
    maxRetriesPerRequest: 1,
    enableOfflineQueue: false,
    // Não fica tentando reconectar em loop infinito se o Redis estiver fora.
    retryStrategy: (times) => (times > 5 ? null : Math.min(times * 500, 3000)),
  });
}
