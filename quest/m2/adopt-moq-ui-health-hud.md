# [S] Adopt upstream @moq/watch player state and quality in the Inspect MoQ HUD

## Goal

Drive Hang's remote-tile Inspect MoQ telemetry and playback-error/autoplay states from `@moq/watch`'s canonical `player.out.quality` (`verdict`, `evidence`, rates, delay, counters) and `player.out.state` (`audioBlocked`, buffering, codec/decoder failures) once upstream ships them, removing duplicate viewer health polling and rate math while keeping Hang's Tailwind tile overlay, `NetworkDebug`, and local publisher health grading here.

## Plan

Decided 2026-12-24 (maintainer, `/quest-plan`):
- ✅ Move generic `Health` grading, evidence formatting, and telemetry HUD components upstream to `moq-dev/moq` and adopt them here rather than keeping 915 LoC (including tests) of generic MoQ telemetry UI in `hang.live` (rejected: leaving `debug.ts` + `health.ts` permanently in `hang.live`).

Superseded 2026-12-25 (maintainer, `/quest-import` of [moq-dev/moq#13844](https://github.com/moq-dev/moq/issues/13844) in [moq-dev/moq#13854](https://github.com/moq-dev/moq/pull/13854)):
- ✅ Fold viewer health `verdict` and `evidence` into `@moq/watch` `player.out.quality` (alongside `player.out.state`) and keep Hang's Tailwind tile HUD and publisher health grading in `moq-dev/hang.live` rather than moving them into private `@moq/ui` (rejected: moving the Tailwind tile overlay and publisher grading into `@moq/ui`).

Implementation guidance:
- Bump the `moq/` submodule and `flake.nix` `inputs.moq.url` to a published revision containing [moq-dev/moq#13844](https://github.com/moq-dev/moq/issues/13844) (following `CONTRIBUTING.md`'s MoQ update steps).
- Wire `connection` into `Watch.Player` (`app/src/room/watch.ts`), replace Hang's viewer health poller (`app/src/room/health.ts` viewer branch) and manual bitrate/FPS/stall rate polling in `app/src/room/debug.ts` with `player.out.quality`, and drive remote-tile buffering/error/autoplay-blocked UI from `player.out.state`.
- Keep Hang's Tailwind tile overlay positioning (`Broadcast.overlay()`), local publisher grading (`Health.publisher` in `app/src/room/health.ts`), and `NetworkDebug`, aiming to keep `debug.ts` + `health.ts` lean and focused on high-signal MoQ telemetry (transport, active rendition + simulcast switches, clock-free playout latency, and upstream `player.out.quality` / `player.out.state`).

## Waiting

- moq-dev/moq: [moq-dev/moq#13844](https://github.com/moq-dev/moq/issues/13844) lands and is published in a `moq/` revision we can pin (`player.out.state` and `player.out.quality` with viewer `verdict` and `evidence`). Check: `moq-dev/moq#13844` is closed and the merged commit is in `moq-dev/moq` `main`.

## Related

- [Trim pruned diagnostics export, wall-clock latency, and MoQ Boy telemetry](/quest/m2/trim-pruned-diagnostics-hud.md) - removes pruned `#261` diagnostics bloat from `debug.ts` beforehand
- [Try and promote the Network X-Ray HUD](/quest/m2/network-xray-promote.md)
