import { describe, expect, it } from 'vitest';
import { CircuitBreaker, CircuitOpenError, HttpStatusError, isRetryable } from '@/integrations/tracker/http-resilience';

describe('CircuitBreaker', () => {
  it('abre após N falhas, rejeita durante o cooldown e fecha após sucesso', async () => {
    let agora = 0;
    const cb = new CircuitBreaker(2, 1000, () => agora);
    const falha = () => Promise.reject(new Error('x'));
    await expect(cb.exec(falha)).rejects.toThrow('x');
    await expect(cb.exec(falha)).rejects.toThrow('x');
    expect(cb.state).toBe('open');
    await expect(cb.exec(async () => 1)).rejects.toBeInstanceOf(CircuitOpenError);
    agora = 1500;
    expect(cb.state).toBe('half-open');
    expect(await cb.exec(async () => 1)).toBe(1);
    expect(cb.state).toBe('closed');
  });

  it('classifica erros retentáveis', () => {
    expect(isRetryable(new HttpStatusError(503, null))).toBe(true);
    expect(isRetryable(new HttpStatusError(429, null))).toBe(true);
    expect(isRetryable(new HttpStatusError(404, null))).toBe(false);
    expect(isRetryable(new TypeError('fetch failed'))).toBe(true);
    expect(isRetryable(new CircuitOpenError())).toBe(false);
  });
});
