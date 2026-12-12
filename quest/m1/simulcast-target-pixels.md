# [XS] Request simulcast resolution from rendered pixel area

## Goal

Remote video tiles request a simulcast target pixel count matching their actual rendered backing-buffer pixel area, accounting for squared scale/zoom and device pixel ratio.

## Plan

Decided 2026-12-01 (maintainer, `/quest-import` adversarial triage): ✅ keep in `m1` as a high-ROI math fix in the MoQ simulcast showcase path (rejected: close).

- In `app/src/room/broadcast.ts:195-205` (`Broadcast.#runTarget`), compute target pixels using `(scale * zoom) ** 2` and `Settings.render.scale ** 2` (matching `app/src/room/video.ts:164-168, 378-383` and `app/src/room/canvas.ts:76-99`) instead of linear `scale * zoom` without DPR.
- Add a unit test verifying the target pixel calculation across shrunk tiles, zoomed tiles, and 2x HiDPI displays.

## Closes

- [#125](https://github.com/moq-dev/hang.live/issues/125)
