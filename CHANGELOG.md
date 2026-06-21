# Changelog

All notable changes to this project are documented here.
The format is based on [Keep a Changelog](https://keepachangelog.com/en/1.1.0/),
and this project adheres to [Semantic Versioning](https://semver.org/spec/v2.0.0.html).

## [0.1.0] - 2026-06-21

### Added

- `RateLimiter` — token-bucket limiter with continuous refill, burst capacity, and
  fair FIFO waiting.
- `acquire(cost?)` (blocking), `tryAcquire(cost?)` (non-blocking), and
  `schedule(fn, cost?)` — all supporting weighted costs.
- `AbortSignal` support to cancel a pending wait; `available` and `pending`
  introspection; injectable `clock` for deterministic tests.
- ESM + CJS builds, types, and CI across Node 18 / 20 / 22.
