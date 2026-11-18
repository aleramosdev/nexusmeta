export type CircuitState = 'CLOSED' | 'OPEN' | 'HALF_OPEN';

export interface CircuitBreakerOptions {
  failureThreshold?: number;
  resetTimeoutMs?: number;
  halfOpenMaxCalls?: number;
}

export interface RetryOptions {
  maxAttempts?: number;
  baseDelayMs?: number;
  maxDelayMs?: number;
  jitter?: boolean;
  retryIf?: (err: any) => boolean;
}

export class CircuitOpenError extends Error {
  public readonly serviceName: string;
  public readonly status = 503;
  public readonly code = 'CIRCUIT_OPEN';

  constructor(serviceName: string) {
    super(`Serviço externo temporariamente indisponível (${serviceName}). Tente novamente em instantes.`);
    this.serviceName = serviceName;
  }
}

export class CircuitBreaker {
  public state: CircuitState = 'CLOSED';
  private failures = 0;
  private halfOpenTrialCount = 0;
  private openedAt = 0;
  private lastErrorMessage: string | null = null;
  private totalSuccess = 0;
  private totalFailure = 0;

  private readonly failureThreshold: number;
  private readonly resetTimeoutMs: number;
  private readonly halfOpenMaxCalls: number;

  constructor(public readonly name: string, options: CircuitBreakerOptions = {}) {
    this.failureThreshold = Math.max(2, options.failureThreshold ?? 5);
    this.resetTimeoutMs = Math.max(2000, options.resetTimeoutMs ?? 30_000);
    this.halfOpenMaxCalls = Math.max(1, options.halfOpenMaxCalls ?? 2);
  }

  public canExecute(): boolean {
    if (this.state === 'CLOSED') return true;
    if (this.state === 'OPEN') {
      if (Date.now() - this.openedAt >= this.resetTimeoutMs) {
        this.state = 'HALF_OPEN';
        this.halfOpenTrialCount = 0;
        return true;
      }
      return false;
    }
    // HALF_OPEN
    return this.halfOpenTrialCount < this.halfOpenMaxCalls;
  }

  public async execute<T>(fn: () => Promise<T>): Promise<T> {
    if (!this.canExecute()) {
      throw new CircuitOpenError(this.name);
    }
    if (this.state === 'HALF_OPEN') {
      this.halfOpenTrialCount += 1;
    }
    try {
      const result = await fn();
      this.onSuccess();
      return result;
    } catch (err: any) {
      // Erros 4xx do cliente (bad request/auth) nao devem derrubar o circuito da infra externa
      const status = Number(err?.status || err?.statusCode || 0);
      if (status >= 400 && status < 500 && status !== 429 && status !== 408) {
        this.onSuccess();
      } else {
        this.onFailure(err);
      }
      throw err;
    }
  }

  public onSuccess(): void {
    this.failures = 0;
    this.halfOpenTrialCount = 0;
    this.state = 'CLOSED';
    this.totalSuccess += 1;
  }

  public onFailure(err?: any): void {
    this.failures += 1;
    this.totalFailure += 1;
    this.lastErrorMessage = String(err?.message || err || 'Erro externo').slice(0, 200);
    if (this.state === 'HALF_OPEN' || this.failures >= this.failureThreshold) {
      this.state = 'OPEN';
      this.openedAt = Date.now();
    }
  }

  public reset(): void {
    this.state = 'CLOSED';
    this.failures = 0;
    this.halfOpenTrialCount = 0;
    this.openedAt = 0;
    this.lastErrorMessage = null;
  }

  public getStats() {
    return {
      name: this.name,
      state: this.state,
      failures: this.failures,
      totalSuccess: this.totalSuccess,
      totalFailure: this.totalFailure,
      lastError: this.lastErrorMessage,
      openedAgoMs: this.state === 'OPEN' ? Math.max(0, Date.now() - this.openedAt) : 0,
    };
  }
}

class CircuitBreakerRegistry {
  private readonly breakers = new Map<string, CircuitBreaker>();

  public get(name: string, options?: CircuitBreakerOptions): CircuitBreaker {
    let cb = this.breakers.get(name);
    if (!cb) {
      cb = new CircuitBreaker(name, options);
      this.breakers.set(name, cb);
    }
    return cb;
  }

  public snapshot() {
    return Array.from(this.breakers.values()).map((b) => b.getStats());
  }

  public resetAll(): void {
    for (const b of this.breakers.values()) b.reset();
  }
}

export const circuitBreakerRegistry = new CircuitBreakerRegistry();

export async function withRetryAndBackoff<T>(
  fn: (attempt: number) => Promise<T>,
  options: RetryOptions = {}
): Promise<T> {
  const maxAttempts = Math.max(1, Math.min(6, options.maxAttempts ?? 3));
  const baseDelayMs = Math.max(50, options.baseDelayMs ?? 300);
  const maxDelayMs = Math.max(baseDelayMs, options.maxDelayMs ?? 8000);
  const useJitter = options.jitter !== false;

  let lastErr: any;
  for (let attempt = 1; attempt <= maxAttempts; attempt++) {
    try {
      return await fn(attempt);
    } catch (err: any) {
      lastErr = err;
      if (err instanceof CircuitOpenError) throw err;
      const shouldRetry =
        attempt < maxAttempts &&
        (options.retryIf
          ? options.retryIf(err)
          : isTransientHttpError(err));
      if (!shouldRetry) throw err;

      const expDelay = Math.min(maxDelayMs, baseDelayMs * Math.pow(2, attempt - 1));
      const waitMs = useJitter ? Math.round(expDelay * (0.5 + Math.random() * 0.5)) : expDelay;
      await new Promise((r) => setTimeout(r, waitMs));
    }
  }
  throw lastErr;
}

export function isTransientHttpError(err: any): boolean {
  const status = Number(err?.status || err?.statusCode || 0);
  if (status === 429 || status === 408 || status >= 500) return true;
  const msg = String(err?.message || err || '').toLowerCase();
  return (
    msg.includes('timeout') ||
    msg.includes('aborted') ||
    msg.includes('econnreset') ||
    msg.includes('etimedout') ||
    msg.includes('econnrefused') ||
    msg.includes('fetch failed') ||
    msg.includes('network')
  );
}

export interface ResilientFetchOptions extends CircuitBreakerOptions {
  timeoutMs?: number;
  retry?: RetryOptions | false;
  /** Atalho compatível: número de novas tentativas além da requisição inicial (0 = sem retry). */
  retries?: number;
}

/**
 * Executa fetch HTTP externo protegido por Circuit Breaker, Timeout obrigatório e Retry com Exponential Backoff + Jitter.
 */
export async function resilientFetch(
  serviceName: string,
  url: string,
  init: RequestInit = {},
  options: ResilientFetchOptions = {}
): Promise<Response> {
  const breaker = circuitBreakerRegistry.get(serviceName, options);
  const timeoutMs = Math.max(1000, options.timeoutMs ?? 12_000);

  const runOnce = async () => {
    const signal = init.signal || AbortSignal.timeout(timeoutMs);
    const resp = await fetch(url, { ...init, signal });
    if (resp.status >= 500 || resp.status === 429) {
      const err: any = new Error(`HTTP ${resp.status} de ${serviceName}`);
      err.status = resp.status;
      err.response = resp;
      throw err;
    }
    return resp;
  };

  return breaker.execute(async () => {
    if (options.retry === false || options.retries === 0) {
      return runOnce();
    }
    const method = String(init.method || 'GET').toUpperCase();
    // Retry automático apenas para verbos idempotentes ou quando caller configurou explicitamente retryIf
    const defaultRetryAttempts = method === 'GET' || method === 'HEAD' || method === 'PUT' || method === 'DELETE' ? 3 : 1;
    const explicitAttempts =
      typeof options.retries === 'number' && Number.isFinite(options.retries)
        ? Math.max(1, Math.floor(options.retries) + 1)
        : undefined;
    const retryCfg = options.retry && typeof options.retry === 'object' ? options.retry : {};
    return withRetryAndBackoff(runOnce, {
      maxAttempts: retryCfg.maxAttempts ?? explicitAttempts ?? defaultRetryAttempts,
      ...retryCfg,
    });
  });
}
