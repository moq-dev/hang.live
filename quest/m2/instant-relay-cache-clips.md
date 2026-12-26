# [S] Instant local -15s clips from the MoQ relay cache

## Goal

Let any visitor click **"Clip last 15s"** on a remote tile to download a playable MP4 of the last 15 seconds straight from the relay's 30-second cache in under a second—delegating bounded-range reading, keyframe-aligned audio sync, rotation metadata, and lazy `mediabunny` remuxing to upstream `@moq/watch` so Hang adds zero media-muxing plumbing or initial-bundle cost.

Non-goals: server-side clip storage or shareable hosted clip URLs (waits for `moq.pro` `moq-archive` rooms), multi-tile canvas compositing, client-side re-encoding (`MediaRecorder`), clipping un-relayed local camera captures, or duplicating MP4 muxing code inside `hang.live`.

## Plan

Decided 2026-12-26 (maintainer, `/quest-plan` and PR `#274` review):
- ✅ Keep bounded-range MP4 clip remuxing (`mediabunny`, keyframe-aligned audio start, catalog `rotation`/`flip` metadata) upstream in `moq-dev/moq` ([moq-dev/moq#14361](https://github.com/moq-dev/moq/issues/14361)) and keep this Hang quest a thin tile trigger + download flow once upstream ships it, honoring `AGENTS.md` and `REVIEW.md` (rejected: adding `mediabunny` directly to `app/package.json` and maintaining a bespoke MP4 exporter in Hang; `MediaRecorder` real-time re-encoding; dropping instant clips).

Implementation guidance:
- Bump the `moq/` submodule and `flake.nix` `inputs.moq.url` (following `CONTRIBUTING.md`'s MoQ updates steps) to a published upstream commit containing [moq-dev/moq#14361](https://github.com/moq-dev/moq/issues/14361).
- Expose a thin `clip(duration, signal)` method on `WatchBroadcast` (`app/src/room/watch.ts`) calling upstream `@moq/watch`'s lazy clip exporter against `#player` with a `15s` trailing window and an `AbortSignal` timeout/cleanup guard, returning an MP4 `Blob`.
- Add a compact `"Clip 15s"` button on remote tiles with live video or audio (on hover/focus alongside the tile's audio/quality controls) that shows an in-flight spinner, downloads `hang-<room>-<name>-<utc>.mp4` (revoking the object URL cleanly), and surfaces upstream errors inline if the relay cache is empty, the broadcast went offline, or a codec cannot be muxed into MP4.
- Keep `scripts/check-public-types.ts` green and verify the lazy clip chunk stays out of the eager `app/dist` entry bundle.
- **Tests**:
  - Unit tests (`Manual` clock) covering `WatchBroadcast.clip()` abort/cleanup on tile leave, filename sanitization, object-URL revocation, and inline error surfacing.
  - Browser media test in `app/test/media.browser.ts` against the local relay: publish a live broadcast (including a rotated video source if available) for several seconds, click `"Clip 15s"`, and verify a non-empty playable MP4 `Blob` downloads cleanly without silence at the start.

## Waiting

- moq-dev/moq: [moq-dev/moq#14361](https://github.com/moq-dev/moq/issues/14361) lands and is published in a `moq/` revision we can pin (reusable bounded-range MP4 clip exporter in `@moq/watch` with lazy `mediabunny`, keyframe-aligned audio start, and catalog `rotation`/`flip` metadata). Check: `moq-dev/moq#14361` is closed and the merged commit is in `moq-dev/moq` `main`.

## Related

- [Bump moq/ submodule for browser A/V sync and archive rewind](/quest/m2/bump-moq-for-dvr-rewind.md)
- [Instant -30s room time-travel (live-to-DVR scrub)](/quest/m2/room-time-travel-dvr.md)
- [Per-viewer quality/priority overrides, local zoom decoupling, and tile-relative pointers](/quest/m2/per-viewer-screen-quality-and-pointers.md)
- [Per-peer tile volume and local mute controls](/quest/m2/per-peer-volume-and-mute.md)
