# [M] Surface playout latency, transport metrics, demo telemetry, and diagnostics export

## Goal

Make MoQ's low-latency delivery and transport behavior immediately measurable and shareable inside `Inspect MoQ`: show per-tile clock-skew-free playout latency (`sync.out.delay` + `probe.rtt / 2`) alongside a caveated frame-presentation wall-clock estimate, add transport mode and loss/credit-stall metrics to `NetworkDebug` (including WebSocket `connection.stats()`), enable `Inspect MoQ` on the lone-visitor MoQ Boy tile, and provide one-click token-free diagnostic JSON export.

## Plan

Decided 2026-12-25 (autonomous `/quest-plan` from UX & resilience audit):
- ✅ Build latency, transport counters, game-tile telemetry, and diagnostic export on today's public `@moq/*` APIs (`sync.out.delay`, `Catalog.wallClockTime`, `connection.transport`/`liveness`/`sample`/`stats()`, `Health.toJSON`) so it ships independently without waiting on upstream `player.out.quality` (rejected: blocking all latency/transport telemetry on `moq` 0.23).
- ✅ Lead with the clock-skew-free playout latency breakdown (`sync.out.delay` + `probe.rtt / 2`) as the primary per-tile latency readout, and sample wall-clock frame presentation delta (`Clock.wall() - wallClockTime(catalog.sync.clock, framePts)`) only when a new frame is uploaded (never on the 250 ms poll timer), showing it only as a clearly caveated estimate (`est. ~<ms>, wall clock`) when consistent with the skew-free floor (within `[rtt/2, rtt/2 + delay + 1000 ms]`) rather than claiming exact glass-to-glass latency (rejected: polling frame age every 250 ms, which adds inter-frame wait sawtooth on low-FPS screen shares; displaying uncalibrated `[RTT/2, 5 s]` wall-clock deltas as measured latency).

Implementation guidance:
- **Expose timing signals on `WatchBroadcast` and presentation-time sampling (`app/src/room/watch.ts`, `app/src/room/video.ts`)**:
  - Expose public read-only getters from `#player`: `delay: this.#player.sync.out.delay` and `catalog: this.#player.broadcast.out.catalog` (carrying `sync.clock`).
  - Record an `estimatedWallDeltaMs` sample at frame upload time in `Video.#runFrame` (`app/src/room/video.ts:154-166`) using the uploaded `VideoFrame.timestamp` and `Clock.wall()` minus `Catalog.wallClockTime(clock, Math.floor(frame.timestamp), 1_000_000)` (guarding `frame.timestamp >= 0` and safe integer), so inter-frame intervals on low-FPS screen shares do not inflate the reading.
- **Per-tile latency readout in `Debug` (`app/src/room/debug.ts`)**:
  - Primary readout on every watched tile (zero clock skew): playout buffer (`sync.out.delay`) and estimated transport+playout delay (`probe.rtt / 2 + sync.out.delay`, e.g., `buf 52 ms · ~68 ms live`).
  - Secondary readout when `estimatedWallDeltaMs` is defined and plausible (`>= rttMs / 2` and `<= rttMs / 2 + delayMs + 1000`): show `est. ~<ms> (wall clock)` clearly distinguished from the skew-free buffer+RTT measurement.
- **Upgrade room-wide `NetworkDebug` (`app/src/room/debug.ts`)**:
  - Display `connection.transport` (`WebTransport / QUIC` vs `WebSocket / QMux`), `connection.liveness` (when defined), and datagram availability.
  - Subscribe to `connection.sample` while `Inspect MoQ` is open for WebTransport counters (`estimatedSendRate`, `packetsLost` / `bytesLost`), AND poll public `await connection.stats()` on `NetworkDebug`'s interval (and when taking a diagnostics snapshot) on WebSocket where `Reload` leaves `connection.sample` undefined (`moq/js/net/src/connection/stats.ts:183-185`), so QMux `creditStalls` and `creditStalled` actually populate on WebSocket fallback.
  - Add a `"Copy diagnostics"` button (clickable via `pointer-events-auto`) that copies a privacy-safe JSON snapshot (strictly excluding room tokens/secrets and full query strings): browser UA, active `transport`/`liveness`, relay hostname, latest `probe` plus `sample` / `await connection.stats()` counters, and per-tile `Health.toJSON` verdicts/evidence, active rendition, `playoutDelayMs`, `estimatedWallDeltaMs`, and any video/audio error messages.
- **Inspect MoQ on the MoQ Boy demo tile (`app/src/room/game.ts`, `app/src/room/debug.ts`)**:
  - Remove the `if (source.role === "game") return;` skip (`app/src/room/debug.ts:95-96`) and expose read-only watch telemetry getters (`connection`, `video`, `audio`, `delay`, `catalog`, `feedback()`) on `Game` so solo visitors playing MoQ Boy can open `Inspect MoQ` and watch live bitrate, FPS, playout delay, RTT, and health on the demo tile.
- **Tests**: Add unit tests in `app/src/room/debug.test.ts` covering skew-free playout latency, upload-sampled wall-clock delta plausibility gating (rejecting skewed clocks), WebSocket `connection.stats()` `creditStalls` polling, diagnostic JSON redaction (no `jwt`/tokens), and `Game` tile telemetry rendering.

## Related

- [Adopt upstream @moq/watch player state and quality in the Inspect MoQ HUD](/quest/m2/adopt-moq-ui-health-hud.md) - will later simplify viewer health/quality polling onto `player.out.quality` while keeping upload-sampled wall-clock estimates, `NetworkDebug`, game telemetry, and diagnostics export
- [Ambient connection status pill, in-room reconnect banner, and retry](/quest/m2/connection-status-and-retry.md)
- [Try and promote the Network X-Ray HUD](/quest/m2/network-xray-promote.md)
- [moq-dev/moq#14079](https://github.com/moq-dev/moq/issues/14079) - upstream follow-up to expose `Connection.version` for `NetworkDebug` and diagnostic snapshots
