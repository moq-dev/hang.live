# [S] Ambient connection status pill, in-room reconnect banner, and retry

## Goal

Visitors always see accurate connection state and transport mode inside a room (`QUIC` vs `WS fallback`, RTT, `Connecting…`, `Reconnecting…`, `Offline`), never see `"hang live"` during connection or silent avatar drops on outages, and can recover initial or stalled connections (and failed MoQ Boy demo connects or lost WebGL2 contexts) without losing the room.

## Plan

Decided 2026-12-25 (autonomous `/quest-plan` from UX & resilience audit):
- ✅ Add an ambient status/transport pill beside the header logo plus an in-room reconnect/error banner and in-place `connection.retry()` instead of tearing down `<App>` on dial errors (rejected: leaving `<Logo>` binary `live`/`offline`; putting connection status only inside `Inspect MoQ`; leaving `Game` and `Canvas` errors silent).
- ✅ Keep landing page `/` connection-free and keep the lone-visitor MoQ Boy game opt-in per [#244](https://github.com/moq-dev/hang.live/pull/244) (rejected: auto-connecting `/` or auto-starting the game).

Implementation guidance:
- **Ambient connection/transport pill (`app/src/layout/app.tsx`, `app/src/layout/logo.tsx`)**:
  - Fix `<Logo>` (`app/src/layout/logo.tsx:9-12`) so `status === "connecting"` no longer reads as `"live"`.
  - Render a compact status pill beside `<Logo>` (kept visible on mobile even when the nav menu opens) driven by public `@moq/net` `Connection` signals: `status`, `transport`, `liveness`, `failure`, and `error`.
  - Connected: show transport (`QUIC` for `"webtransport"`, `WS` for `"websocket"`) and live RTT when `probe` is active; clicking the pill toggles `Settings.debug.tracks` (`Inspect MoQ`).
  - Connecting / reconnecting / stale (`status === "connecting"` or `liveness === "stale"`): show an amber `"Connecting…"` / `"Reconnecting…"` / `"Connection stalled…"` pill with `failure?.message` detail (no Retry button here, since `connection.retry()` is a no-op while dialing or still established per `moq/js/net/src/connection/pool.ts:535-543`).
  - Backoff between retries (`status === "disconnected"` with `error === undefined`): keep the amber `"Reconnecting…"` pill (never flashing a red failure banner on transient backoff cycles) and offer a `"Retry now"` button calling `connection.retry()`, which cuts the backoff timer short.
  - Stopped / failed (`error !== undefined`): show a clear in-room alert banner with `error.message` and a `"Retry"` button calling `connection.retry()` (or re-requesting a grant if the Worker join failed).
- **In-place retry and token-renewal wakeup (`app/src/sup.tsx`, `app/src/join.ts`)**:
  - When a grant is already held and the initial dial fails (`connection.error`), retry via `connection.retry()` rather than abandoning the grant and re-running `Api.join` (only re-calling `Api.join` when the grant request itself failed or the token expired). Keep `<App>` mounted across transient reconnects once entered (aligns with `drop-preview-lobby.md`).
  - In `Join.#run` (`app/src/join.ts:62-71`), after updating `tokens` on renewal, call `connection.retry()` when `connection.status.peek() === "disconnected"` so a renewed token wakes an expired-token backoff immediately instead of waiting out the backoff timer.
- **MoQ Boy demo connection failure (`app/src/room/game.ts`, `app/src/room/index.ts`, `app/src/room/offer.ts`)**:
  - Expose `#connection.error` on `Game` (`app/src/room/game.ts:81`) so `Room.#playGame` (`app/src/room/index.ts:129-133`) stops hanging forever on `"Connecting to the game…"` when the demo relay fails its first dial; show an inline failure message with Retry (`game.retry()` calling `#connection.retry()`) and Dismiss.
- **Graceful WebGL2 context loss (`app/src/room/canvas.ts`, `app/src/sup.tsx`)**:
  - Expose a reactive lost/failed state on `Canvas` when `webglcontextlost` fires or `webglcontextrestored` fails `GLContext.create` (replacing the uncaught throw at `app/src/room/canvas.ts:70`) and render a lightweight overlay banner (`"Graphics context lost — restoring…"` / `"Reload"`).
- **Tests**: Add unit tests covering `Join` retry/renewal wakeup, `Game` connection-error transition out of `"Connecting to the game…"`, `Canvas` context-loss/restore failure handling, and header status states (`connecting`, `stale`, `connected` over `webtransport`/`websocket`, `failed`).

## Related

- [Drop the pre-join preview lobby](/quest/m2/drop-preview-lobby.md)
- [Drop notification sounds, Git LFS, and redundant SVGs](/quest/m2/drop-sounds-lfs-extra-svgs.md)
- [Surface playout latency, transport metrics, demo telemetry, and diagnostics export](/quest/m2/latency-and-diagnostics-hud.md)
- [moq-dev/moq#14079](https://github.com/moq-dev/moq/issues/14079) - upstream follow-up for `navigator.connection` handoff redial and exposing `Connection.version`
