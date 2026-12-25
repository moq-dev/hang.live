# [M] Adopt upstream @moq/room and @moq/watch hooks to drop shadow wrappers

## Goal

Replace Hang's shadow room/watch/audio wrappers (`app/src/room/remotes.ts`, most of `app/src/room/watch.ts`, screen metadata duplication in `app/src/room/local.ts`, and duplicate `GainNode`/fade output in `app/src/room/audio.ts`) with public `@moq/room` and `@moq/watch` APIs once upstream lands them.

## Plan

Decided 2026-12-24 (maintainer, `/quest-plan`):
- ✅ File upstream `moq-dev/moq` issue for the missing `@moq/room` and `@moq/watch` hooks and track Hang's adoption here once released (rejected: keeping local wrappers permanently; blocking on `@moq/json` 0.23 `Checkpoint`, which Hang already chose not to wait on in `#226`).

Implementation guidance:
- Bump the `moq/` submodule and `flake.nix` `inputs.moq.url` to a published revision containing [moq-dev/moq#13843](https://github.com/moq-dev/moq/issues/13843) (following `CONTRIBUTING.md`'s MoQ update steps).
- Drop manual `Metadata.serve(this.core.screen.broadcast, ...)` in `app/src/room/local.ts` in favor of `@moq/room` `Local`'s screen user metadata support.
- Route tile volume and panning into `@moq/watch` `Audio.Emitter` via `volume` (`Settings.audio.volume`) and `pan` (`Broadcast.audio.pan`) instead of muting `Watch.Player`'s emitter to `volume: 0` (`app/src/room/watch.ts` and `app/src/room/game.ts`) and building a second `GainNode` + fade + `StereoPannerNode` in `app/src/room/audio.ts` (leaving `room/audio.ts` as only the volume-ring `AnalyserNode`). Migrate `app/src/room/game.ts`'s `Watch.Player` onto the same `volume` and `pan` wiring while preserving its `game.sound` and `Settings.audio.enabled` mute gating so MoQ Boy stays audible and spatially panned when unmuted.
- Replace `app/src/room/remotes.ts` (+ `remotes.test.ts`) and `WatchBroadcast`'s manual `Watch.Player` + `Metadata.consume` setup (`app/src/room/watch.ts`) with `@moq/room`'s `Room` / `Member` configured for headless WebGL rendering, attaching only Hang's `consumeExtras` and `Watch.latestFrame`.

## Waiting

- moq-dev/moq: [moq-dev/moq#13843](https://github.com/moq-dev/moq/issues/13843) lands and is published in a `moq/` revision we can pin (screen user metadata on `@moq/room` `Local`, optional `pan` on `@moq/watch` `Audio.Emitter`, and headless player options on `@moq/room` `Room`/`Member`). Check: `moq-dev/moq#13843` is closed and the merged commit is in `moq-dev/moq` `main`.

## Related

- [Adopt upstream @moq/ui health HUD](/quest/m2/adopt-moq-ui-health-hud.md)
