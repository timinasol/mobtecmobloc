/** Utilitários de resiliência para chamadas HTTP externas. */

export class CircuitOpenError extends Error {
  constructor() {
    super('Circuit breaker aberto: provedor temporariamente indisponível');
    this.name = 'CircuitOpenError';
  }
}

/**
 * Circuit breaker simples: após `threshold` falhas consecutivas, rejeita
 * chamadas por `cooldownMs`; depois permite uma tentativa (half-open).
 */
export class CircuitBreaker {
  private failures = 0;
  private openedAt: number | null = null;

  constructor(
    private readonly threshold = 5,
    private readonly cooldownMs = 30_000,
    private readonly now: () => number = Date.now,
  ) {}

  get state(): 'closed' | 'open' | 'half-open' {
    if (this.openedAt === null) return 'closed';
    return this.now() - this.openedAt >= this.cooldownMs ? 'half-open' : 'open';
  }

  async exec<T>(fn: () => Promise<T>): Promise<T> {
    if (this.state === 'open') throw new CircuitOpenError();
    try {
      const r = await fn();
      this.failures = 0;
      this.openedAt = null;
      return r;
    } catch (err) {
      this.failures++;
      if (this.failures >= this.threshold || this.state === 'half-open') this.openedAt = this.now();
      throw err;
    }
  }
}

export class HttpStatusError extends Error {
  constructor(
    public readonly status: number,
    public readonly body: unknown,
  ) {
    super(`HTTP ${status}`);
    this.name = 'HttpStatusError';
  }
}

/** Erros que valem nova tentativa: rede, timeout, 429 e 5xx. */
export function isRetryable(err: unknown): boolean {
  if (err instanceof HttpStatusError) return err.status === 429 || err.status >= 500;
  return !(err instanceof CircuitOpenError);
}

const sleep = (ms: number) => new Promise((r) => setTimeout(r, ms));

/** Retry com backoff exponencial + jitter. */
export async function withRetry<T>(
  fn: () => Promise<T>,
  { retries, baseDelayMs = 300 }: { retries: number; baseDelayMs?: number },
): Promise<T> {
  let tentativa = 0;
  for (;;) {
    try {
      return await fn();
    } catch (err) {
      if (tentativa >= retries || !isRetryable(err)) throw err;
      const delay = baseDelayMs * 2 ** tentativa + Math.floor(Math.random() * baseDelayMs);
      tentativa++;
      await sleep(delay);
    }
  }
}
