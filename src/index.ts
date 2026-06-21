/**
 * ratebucket — a token-bucket rate limiter with fair FIFO waiting, weighted
 * costs, and AbortSignal support. Zero dependencies.
 *
 * @packageDocumentation
 */

export {
  RateLimiter,
  type RateLimiterOptions,
  type AcquireOptions,
} from "./rate-limiter.js";
