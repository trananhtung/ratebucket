import { describe, expect, it, vi } from "vitest";
import { RateLimiter } from "../src/rate-limiter.js";

describe("RateLimiter — construction", () => {
  it("rejects invalid options", () => {
    expect(() => new RateLimiter({ rate: 0 })).toThrow(RangeError);
    expect(() => new RateLimiter({ rate: 1, interval: 0 })).toThrow(RangeError);
    expect(() => new RateLimiter({ rate: 1, burst: 0 })).toThrow(RangeError);
  });

  it("starts full to the burst capacity", () => {
    const rl = new RateLimiter({ rate: 5, burst: 10 });
    expect(rl.available).toBe(10);
  });

  it("defaults burst to rate", () => {
    expect(new RateLimiter({ rate: 5 }).available).toBe(5);
  });
});

describe("RateLimiter — tryAcquire & refill (deterministic clock)", () => {
  it("consumes tokens and refills over time", () => {
    const ref = { t: 0 };
    const rl = new RateLimiter({ rate: 10, interval: 1000, clock: () => ref.t });
    expect(rl.tryAcquire(10)).toBe(true); // empties the bucket
    expect(rl.tryAcquire(1)).toBe(false); // nothing left
    ref.t = 500; // 0.5s → +5 tokens
    expect(rl.available).toBeCloseTo(5, 5);
    expect(rl.tryAcquire(5)).toBe(true);
  });

  it("never refills beyond capacity", () => {
    const ref = { t: 0 };
    const rl = new RateLimiter({ rate: 10, interval: 1000, clock: () => ref.t });
    ref.t = 100_000;
    expect(rl.available).toBe(10);
  });

  it("rejects a cost above capacity", () => {
    const rl = new RateLimiter({ rate: 5 });
    expect(() => rl.tryAcquire(6)).toThrow(RangeError);
  });
});

describe("RateLimiter — acquire (blocking)", () => {
  it("resolves immediately when tokens are available", async () => {
    const rl = new RateLimiter({ rate: 100, interval: 1000 });
    const start = Date.now();
    await rl.acquire(1);
    expect(Date.now() - start).toBeLessThan(50);
  });

  it("waits for tokens to refill", async () => {
    const rl = new RateLimiter({ rate: 50, interval: 1000, burst: 1 }); // ~20ms/token
    await rl.acquire(1); // empties bucket
    const start = Date.now();
    await rl.acquire(1); // must wait ~20ms
    expect(Date.now() - start).toBeGreaterThanOrEqual(10);
  });

  it("serves waiters in FIFO order", async () => {
    const rl = new RateLimiter({ rate: 100, interval: 1000, burst: 1 });
    await rl.acquire(1); // drain
    const order: number[] = [];
    const a = rl.acquire(1).then(() => order.push(1));
    const b = rl.acquire(1).then(() => order.push(2));
    const c = rl.acquire(1).then(() => order.push(3));
    await Promise.all([a, b, c]);
    expect(order).toEqual([1, 2, 3]);
  });

  it("rejects a pending acquire when aborted", async () => {
    const rl = new RateLimiter({ rate: 1, interval: 10_000, burst: 1 });
    await rl.acquire(1); // drain
    const ac = new AbortController();
    const p = rl.acquire(1, { signal: ac.signal });
    ac.abort();
    await expect(p).rejects.toBeDefined();
    expect(rl.pending).toBe(0);
  });

  it("does not let tryAcquire jump the queue", async () => {
    const rl = new RateLimiter({ rate: 100, interval: 1000, burst: 1 });
    await rl.acquire(1); // drain
    const waiting = rl.acquire(1); // now queued
    expect(rl.tryAcquire(1)).toBe(false); // must not skip ahead of the waiter
    await waiting;
  });
});

describe("RateLimiter — schedule", () => {
  it("runs the function after acquiring", async () => {
    const rl = new RateLimiter({ rate: 100, interval: 1000 });
    const fn = vi.fn(async () => "done");
    expect(await rl.schedule(fn)).toBe("done");
    expect(fn).toHaveBeenCalledTimes(1);
  });

  it("respects weighted cost", async () => {
    const rl = new RateLimiter({ rate: 1000, interval: 1000, burst: 10 });
    await rl.schedule(async () => 1, 10); // consume all
    expect(rl.available).toBeLessThan(10);
  });
});
