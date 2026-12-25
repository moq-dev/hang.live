# [S] Surface silent tile codec/stall failures and actionable capture/hot-swap errors

## Goal

Eliminate silent frozen avatars, invisible unsupported-codec failures, and touch-unreadable `"Retry"` links by showing lightweight per-tile buffering/error/retry overlays and clear inline feedback for camera, microphone, screen-share, and device hot-swap states.

## Plan

Decided 2026-12-25 (autonomous `/quest-plan` from UX & resilience audit):
- ✅ Surface remote codec mismatches, decode failures, and >500 ms video stalls directly on tiles using today's public `@moq/watch` signals (`source.out.error`, `out.error`, `out.stalled`) with a public retry path (re-creating `Watch.Player` rather than calling `@internal video.retry()`) (rejected: leaving decode errors console-only; calling `@internal` APIs; waiting for upstream `player.out.state`).
- ✅ Surface local permission/device/screen-share errors inline with visible copy and decouple hot-swap toasts from conditional picker buttons (rejected: `title`-only tooltips unreadable on touch; suppressing `0 -> 1` plug-ins).

Implementation guidance:
- **Remote tile media status & recovery (`app/src/room/watch.ts`, `app/src/room/broadcast.ts`)**:
  - Wire public `player.video.source.out.error`, `player.audio.source.out.error`, `player.video.out.stalled`, `player.audio.out.stalled`, and `player.broadcast.out.status` onto `WatchBroadcast`.
  - Add a public `WatchBroadcast.retry()` method that rebuilds the internal `Watch.Player` instance (via a reactive attempt signal) so a permanently latched double decode error can recover without reloading the page or touching `@internal` `video.retry()`.
  - Render a compact per-tile status overlay (positioned via `Broadcast.overlay`, visible even when `Inspect MoQ` is off):
    - Unsupported video or audio codec (`source.out.error`): compact badge naming the failed kind/codec (e.g., `"Unsupported video codec"`).
    - Fatal video/audio decode failure (`video.out.error` / `audio.out.error`): compact error badge with a clickable `"Retry"` button calling `watch.retry()`.
    - Sustained video stall (`video.out.stalled` while `video.active` is set and no fatal error): subtle buffering indicator so a frozen WebGL texture never looks like an active peer sitting still.
- **Actionable local capture, screen-share, and hot-swap UX (`app/src/controls.tsx`)**:
  - Replace the `title`-only error text in `CaptureStatus` (`app/src/controls.tsx:252-279`) with a compact visible inline/popover error message (distinguishing permission refusal from hardware-busy/missing devices) and show a visible `"No microphone found"` message for `Microphone` `unavailable` state (matching `Camera`).
  - Surface `Screen` capture errors (`failure(local.screen.out.state)` when `state.kind === "ended" && state.reason === "error"`, ignoring user picker cancellations `reason === "dismissed"` and normal stops `reason === "stopped"`).
  - Detect suspended local mic capture when `local.microphone.out.source` is live while `local.camera.audio.root` remains `undefined` after a brief settle (using public signals only), showing a `"Tap to activate mic"` state instead of claiming `data-state="live"` while sending silence.
  - Fix `deviceToast` (`app/src/controls.tsx:214-230`): notify on `0 -> 1` plug-ins too (not only `previous !== 0`), and render the toast on a persistent anchor independent of conditional picker chevrons (`enabled()` / `available.length > 1`) so unplugging a second camera (`2 -> 1`) never unmounts `"Camera disconnected"` before it is read.
  - Fix `Microphone` `selectDevice` (`app/src/controls.tsx:318-329`) so clicking the currently active OS-default device toggles consistently instead of silently pinning it.
- **Tests**: Add unit tests for `WatchBroadcast` unsupported-codec exposure and `retry()` recovery, tile status badge transitions, `deviceToast` (`0 -> 1` and `2 -> 1`), `Screen` error vs cancel handling, and suspended-mic detection.

## Related

- [Simplify controls and drop bespoke UI micro-components](/quest/m2/simplify-controls-ui.md)
- [Adopt upstream @moq/room and @moq/watch hooks to drop shadow wrappers](/quest/m2/adopt-moq-room-audio-hooks.md)
- [moq-dev/moq#14078](https://github.com/moq-dev/moq/issues/14078) - upstream follow-up for exposing `RoomLocal` encoder errors and fixing device-unplug `OverconstrainedError` races
- [moq-dev/moq#14079](https://github.com/moq-dev/moq/issues/14079) - upstream follow-up for catching `Audio.Decoder` `audioWorklet.addModule` failures
