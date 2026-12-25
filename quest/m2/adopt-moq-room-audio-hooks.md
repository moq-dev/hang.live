# [M] Adopt upstream @moq/room and @moq/watch hooks to drop shadow wrappers

## Goal

Replace Hang's shadow room/watch/audio wrappers (`app/src/room/remotes.ts`, most of `app/src/room/watch.ts`, and duplicate `GainNode`/fade/panner output in `app/src/room/audio.ts`) with public `@moq/room` and `@moq/watch` APIs once upstream lands them.

## Plan

Decided 2026-12-24 (maintainer, `/quest-plan`):
- ✅ File upstream `moq-dev/moq` issue for the missing `@moq/room` and `@moq/watch` hooks and track Hang's adoption here once released (rejected: keeping local wrappers permanently; blocking on `@moq/json` 0.23 `Checkpoint`, which Hang already chose not to wait on in `#226`).

Updated 2026-12-25 (synced with settled upstream plan `quest/0.22.x/room-headless-and-pan.md` via [moq-dev/moq#13854](https://github.com/moq-dev/moq/pull/13854)):
- Upstream dropped screen user metadata on `Local.screen.broadcast` (to avoid colliding with existing `Metadata.serve` callers), and chose writable per-member `visible`, `target`, and `pan` signals on `@moq/room` `Member` plus optional `pan?: Getter<number | undefined>` on `@moq/watch` `Audio.Emitter` and `Player`.

Implementation guidance:
- Bump the `moq/` submodule and `flake.nix` `inputs.moq.url` to a published revision containing [moq-dev/moq#13843](https://github.com/moq-dev/moq/issues/13843) (following `CONTRIBUTING.md`'s MoQ update steps).
- Keep `Metadata.serve(this.core.screen.broadcast, ...)` in `app/src/room/local.ts` (upstream intentionally leaves per-tile screen user naming to the app).
- Route tile volume and panning into `@moq/watch` `Audio.Emitter` via `volume` (`Settings.audio.volume`) and `pan` (`Broadcast.audio.pan`) instead of muting `Watch.Player`'s emitter to `volume: 0` (`app/src/room/watch.ts` and `app/src/room/game.ts`) and building a second `GainNode` + fade + `StereoPannerNode` in `app/src/room/audio.ts` (leaving `room/audio.ts` as only the volume-ring `AnalyserNode`). Migrate `app/src/room/game.ts`'s `Watch.Player` onto the same `volume` and `pan` wiring while preserving its `game.sound` and `Settings.audio.enabled` mute gating so MoQ Boy stays audible and spatially panned when unmuted.
- Replace `app/src/room/remotes.ts` (+ `remotes.test.ts`) and `WatchBroadcast`'s manual `Watch.Player` + `Metadata.consume` setup (`app/src/room/watch.ts`) with `@moq/room`'s `Room` / `Member`, setting each member's `visible`, `target`, and `pan` signals for headless WebGL rendering and attaching Hang's `consumeExtras` and `Watch.latestFrame`.

## Waiting

- moq-dev/moq: [moq-dev/moq#13843](https://github.com/moq-dev/moq/issues/13843) lands and is published in a `moq/` revision we can pin (optional `pan` on `@moq/watch` `Audio.Emitter`/`Player`, and writable per-member `visible`/`target`/`pan` signals on `@moq/room` `Member`). Check: `moq-dev/moq#13843` is closed and the merged commit is in `moq-dev/moq` `main`.

## Related

- [Adopt upstream @moq/watch player state and quality in the Inspect MoQ HUD](/quest/m2/adopt-moq-ui-health-hud.md)
- [Surface silent tile codec/stall failures and actionable capture/hot-swap errors](/quest/m2/tile-media-recovery-and-errors.md)
