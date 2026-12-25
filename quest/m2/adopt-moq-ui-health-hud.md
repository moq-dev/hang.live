# [S] Adopt upstream @moq/ui health HUD

## Goal

Replace Hang's 690-line Inspect MoQ telemetry implementation (`app/src/room/health.ts` and `app/src/room/debug.ts`) with the shared `@moq/ui` health poller, evidence popover, and tile/network telemetry overlay once upstream ships it, keeping Hang's Inspect MoQ UX intact with minimal room-positioning glue.

## Plan

Decided 2026-12-24 (maintainer, `/quest-plan`):
- ✅ Move generic `Health` grading, evidence formatting, and telemetry HUD components upstream to `moq-dev/moq` and adopt them here rather than keeping 915 LoC (including tests) of generic MoQ telemetry UI in `hang.live` (rejected: leaving `debug.ts` + `health.ts` permanently in `hang.live`).

Implementation guidance:
- Bump the `moq/` submodule and `flake.nix` `inputs.moq.url` to a published revision containing [moq-dev/moq#13844](https://github.com/moq-dev/moq/issues/13844) (following `CONTRIBUTING.md`'s MoQ update steps).
- Delete `app/src/room/health.ts` and `app/src/room/health.test.ts`.
- Replace `Debug` and `NetworkDebug` internals in `app/src/room/debug.ts` (and shrink `app/src/room/debug.test.ts` to Hang's overlay wiring) with `@moq/ui`'s shared health-grade pill, evidence popover, rendition/switch badges, and delivery/PROBE sparkline panels, keeping only `Broadcast.overlay()` positioning and `Settings.debug.tracks` toggling in Hang.

## Waiting

- moq-dev/moq: [moq-dev/moq#13844](https://github.com/moq-dev/moq/issues/13844) lands and is published in a `moq/` revision we can pin (shared `@moq/ui` `Health` poller/evidence formatter, verdict pill + popover, and telemetry overlay). Check: `moq-dev/moq#13844` is closed and the merged commit is in `moq-dev/moq` `main`.

## Related

- [Try and promote the Network X-Ray HUD](/quest/m2/network-xray-promote.md)
- [Adopt upstream @moq/room and @moq/watch hooks to drop shadow wrappers](/quest/m2/adopt-moq-room-audio-hooks.md)
