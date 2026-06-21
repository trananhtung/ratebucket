/** Options for {@link RateLimiter}. */
export interface RateLimiterOptions {
  /** Tokens replenished per `interval`. Must be > 0. */
  rate: number;
  /** Refill window in ms. Default `1000` (so `rate` is "per second"). */
  interval?: number;
  /** Bucket capacity — the maximum burst. Default equals `rate`. */
  burst?: number;
  /** Clock source in ms; injectable for deterministic tests. Defaults to `Date.now`. */
  clock?: () => number;
}

/** Per-call options for {@link RateLimiter.acquire} / {@link RateLimiter.schedule}. */
export interface AcquireOptions {
  /** Abort the wait; the pending acquire rejects and leaves the queue. */
  signal?: AbortSignal;
}

interface Waiter {
  cost: number;
  resolve: () => void;
  reject: (err: unknown) => void;
  detach: () => void;
}

function abortReason(signal?: AbortSignal): unknown {
  return signal?.reason ?? new DOMException("This operation was aborted", "AbortError");
}

/**
 * A token-bucket rate limiter.
 *
 * The bucket holds up to `burst` tokens and refills continuously at
 * `rate / interval` tokens per ms. Each {@link acquire} consumes `cost` tokens,
 * waiting (FIFO, fairly) until enough have accumulated. Use it to stay under an
 * API's requests-per-second — or, with weighted `cost`, under a token-per-minute
 * budget (e.g. LLM TPM limits).
 *
 * @example
 * ```ts
 * const limiter = new RateLimiter({ rate: 5, interval: 1000 }); // 5 req/s
 * await Promise.all(jobs.map((j) => limiter.schedule(() => call(j))));
 * ```
 */
export class RateLimiter {
  private readonly capacity: number;
  private readonly perMs: number;
  private readonly clock: () => number;
  private tokens: number;
  private last: number;
  private readonly queue: Waiter[] = [];
  private timer: ReturnType<typeof setTimeout> | undefined;

  constructor(options: RateLimiterOptions) {
    const interval = options.interval ?? 1000;
    if (!(options.rate > 0)) throw new RangeError("rate must be > 0");
    if (!(interval > 0)) throw new RangeError("interval must be > 0");
    this.capacity = options.burst ?? options.rate;
    if (!(this.capacity > 0)) throw new RangeError("burst must be > 0");
    this.perMs = options.rate / interval;
    this.clock = options.clock ?? Date.now;
    this.tokens = this.capacity;
    this.last = this.clock();
  }

  /** Current available tokens (refilled to "now"). */
  get available(): number {
    this.refill();
    return this.tokens;
  }

  /** Number of callers waiting for tokens. */
  get pending(): number {
    return this.queue.length;
  }

  private refill(): void {
    const now = this.clock();
    const elapsed = now - this.last;
    if (elapsed > 0) {
      this.tokens = Math.min(this.capacity, this.tokens + elapsed * this.perMs);
      this.last = now;
    }
  }

  private pump = (): void => {
    if (this.timer !== undefined) {
      clearTimeout(this.timer);
      this.timer = undefined;
    }
    this.refill();

    while (this.queue.length > 0 && this.queue[0]!.cost <= this.tokens + 1e-9) {
      const waiter = this.queue.shift()!;
      this.tokens -= waiter.cost;
      waiter.detach();
      waiter.resolve();
    }

    if (this.queue.length > 0) {
      const need = this.queue[0]!.cost - this.tokens;
      const waitMs = Math.max(1, Math.ceil(need / this.perMs));
      this.timer = setTimeout(this.pump, waitMs);
    }
  };

  /**
   * Try to consume `cost` tokens immediately. Returns `false` (without waiting)
   * if there aren't enough or other callers are already queued (preserves FIFO).
   */
  tryAcquire(cost = 1): boolean {
    this.validateCost(cost);
    this.refill();
    if (this.queue.length === 0 && cost <= this.tokens + 1e-9) {
      this.tokens -= cost;
      return true;
    }
    return false;
  }

  /**
   * Wait until `cost` tokens are available, then consume them.
   *
   * @throws {RangeError} if `cost` exceeds the bucket capacity (never satisfiable).
   * @throws if the provided `signal` aborts while waiting.
   */
  acquire(cost = 1, options: AcquireOptions = {}): Promise<void> {
    this.validateCost(cost);
    const { signal } = options;
    return new Promise<void>((resolve, reject) => {
      if (signal?.aborted) return reject(abortReason(signal));

      const waiter: Waiter = {
        cost,
        resolve,
        reject,
        detach: () => signal?.removeEventListener("abort", onAbort),
      };
      const onAbort = () => {
        const i = this.queue.indexOf(waiter);
        if (i !== -1) this.queue.splice(i, 1);
        waiter.detach();
        reject(abortReason(signal));
        this.pump();
      };
      signal?.addEventListener("abort", onAbort, { once: true });

      this.queue.push(waiter);
      this.pump();
    });
  }

  /** Acquire `cost` tokens, then run `fn` and return its result. */
  async schedule<T>(fn: () => Promise<T> | T, cost = 1, options: AcquireOptions = {}): Promise<T> {
    await this.acquire(cost, options);
    return fn();
  }

  private validateCost(cost: number): void {
    if (!(cost > 0)) throw new RangeError("cost must be > 0");
    if (cost > this.capacity) {
      throw new RangeError(`cost ${cost} exceeds bucket capacity ${this.capacity}`);
    }
  }
}
