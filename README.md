# ratebucket

> Token-bucket **rate limiter** with fair FIFO waiting, **weighted costs**, and **`AbortSignal`** support. **Zero dependencies**.

[![CI](https://github.com/trananhtung/ratebucket/actions/workflows/ci.yml/badge.svg)](https://github.com/trananhtung/ratebucket/actions/workflows/ci.yml)
[![npm version](https://img.shields.io/npm/v/ratebucket.svg)](https://www.npmjs.com/package/ratebucket)
[![bundle size](https://img.shields.io/bundlephobia/minzip/ratebucket)](https://bundlephobia.com/package/ratebucket)
[![types](https://img.shields.io/npm/types/ratebucket.svg)](https://www.npmjs.com/package/ratebucket)
[![license](https://img.shields.io/npm/l/ratebucket.svg)](./LICENSE)

The best way to handle a `429 Too Many Requests` is to never trigger it.
`ratebucket` paces your outbound calls to stay under an API's limit — *N* requests
per second, with a configurable burst — using a classic token bucket. Waiters are
served fairly (FIFO), costs can be weighted, and any wait is cancellable.

```ts
import { RateLimiter } from "ratebucket";

const limiter = new RateLimiter({ rate: 5, interval: 1000 }); // 5 requests/second

await Promise.all(
  jobs.map((job) => limiter.schedule(() => callApi(job))),
); // never more than ~5 calls hit the API per second
```

## Why ratebucket?

- **Token bucket done right.** Continuous refill, a burst capacity, and fair FIFO
  ordering so no caller starves.
- **Weighted costs.** Charge more than one token per call to respect *token*-based
  budgets (e.g. an LLM's tokens-per-minute limit), not just request counts.
- **Cancellable & non-blocking options.** `acquire` waits, `tryAcquire` never
  blocks, and an `AbortSignal` cleanly cancels a pending wait.
- **Deterministic & testable.** Inject a `clock` for exact, time-free tests.
- **Zero dependencies**, ESM + CJS + types.

## Install

```bash
npm install ratebucket
# or: pnpm add ratebucket  /  yarn add ratebucket  /  bun add ratebucket
```

## API

### `new RateLimiter(options)`

| Option     | Type           | Default    | Description                                   |
| ---------- | -------------- | ---------- | --------------------------------------------- |
| `rate`     | `number`       | (required) | Tokens replenished per `interval`.            |
| `interval` | `number` (ms)  | `1000`     | Refill window — `rate` per this many ms.      |
| `burst`    | `number`       | `rate`     | Bucket capacity (max instantaneous burst).    |
| `clock`    | `() => number` | `Date.now` | Injectable clock for tests.                   |

### `acquire(cost?, { signal? }) → Promise<void>`

Wait until `cost` tokens (default `1`) are available, then consume them. Rejects
if `cost` exceeds capacity, or if `signal` aborts while waiting.

### `tryAcquire(cost?) → boolean`

Consume `cost` tokens immediately, or return `false` without waiting (also `false`
if others are already queued, to preserve fairness).

### `schedule(fn, cost?, { signal? }) → Promise<T>`

`acquire(cost)` then run `fn` and return its result.

```ts
// Respect an LLM tokens-per-minute budget by charging estimated tokens:
const tpm = new RateLimiter({ rate: 90_000, interval: 60_000, burst: 90_000 });
const reply = await tpm.schedule(() => llm.complete(prompt), estimatedTokens);
```

### Introspection

```ts
limiter.available; // tokens available right now (refilled to "now")
limiter.pending;   // number of callers currently waiting
```

## Pairs well with

- [`retryfn`](https://www.npmjs.com/package/retryfn) — if you still hit a 429, retry it (honoring `Retry-After`).
- [`runpool`](https://www.npmjs.com/package/runpool) — cap *concurrency*; `ratebucket` caps *rate*.

## License

[MIT](./LICENSE) © Tung Tran
