# [S] Drop the embedded MoQ Boy game

## Goal

Remove the embedded MoQ Boy Game Boy client, mobile touch cabinet, lone-visitor
offer, and all `role === "game"` coupling across the room, leaving the existing
room header controls (**Open 2nd tab** and **Copy room link** in
`app/src/layout/app.tsx`) as the sole way for a lone visitor to bring another
peer into a hang.

## Plan

Decided 2026-12-27 (delegated by maintainer, `/quest-plan` following first-principles audit):

- ✅ Delete the embedded MoQ Boy game (`game.ts`, `cabinet.ts`, `offer.ts`,
  `alone.ts`, and all `role === "game"` branches) with no replacement banner
  (rejected: keeping ~1,100 LoC of virtual Game Boy cabinet, touch D-pad layout
  math, hardcoded `moq-lite-06` workaround, and cross-cutting `role === "game"`
  branches when `https://moq.dev/boy` already exists as a standalone demo;
  adding a lone-visitor invite bar that would duplicate `RoomNav`'s existing
  "Open 2nd tab" link and "Copy room link" button in `app/src/layout/app.tsx`;
  subscribing to a read-only demo loop video tile).

Implementation guidance:

- Delete `app/src/room/game.ts`, `app/src/room/game.test.ts`,
  `app/src/room/cabinet.ts`, `app/src/room/cabinet.test.ts`,
  `app/src/room/offer.ts`, `app/src/room/alone.ts`, `app/src/room/alone.test.ts`,
  and `app/src/room/commands.test.ts`.
- Keep `app/src/room/animate.ts` (the slow-device render-rest cap kept for all
  rooms in `#238`).
- Move `toolbarWrap` (`width < 640 ? 80 : 0`) from deleted `cabinet.ts` into
  `app/src/room/status.ts` (its only remaining caller).
- Remove `demo?: string`, `DEMO`, `GAME_TILE`, `#declined`, `#played`,
  `#runGame`, `#playGame`, and every `role === "game"` branch across
  `app/src/sup.tsx`, `app/src/room/index.ts`, `app/src/room/space.ts` (`#tap`,
  `#press`, `#wander`, `#play`, `playing()`), `app/src/room/broadcast.ts`,
  `app/src/room/video.ts` (unused `pixelated` texture flag),
  `app/src/room/gesture.ts`, `app/src/room/debug.ts`,
  `app/src/room/diagnostics.ts` (if still present), `app/src/room/health.ts`,
  `app/src/components/stream.tsx`, and `app/test/room.tsx`.
- Delete the now-unused `.above-chat` rules and stale game-pad comment in
  `app/index.css`, and update the stale `.above-chat` / game-offer comment in
  `app/src/room/volume.ts:136`.
- Remove the public MoQ demo relay bullet from `app/src/privacy.tsx` and update
  its "Last Updated" date.
- Update `app/src/room/space.test.ts`, `app/src/room/debug.test.ts`, and
  `app/test/media.browser.ts` (remove the lone-visitor game-offer browser test).

## Closes

- [#242](https://github.com/moq-dev/hang.live/issues/242)

## Related

- [Trim pruned diagnostics export, wall-clock latency, and MoQ Boy telemetry](/quest/m2/trim-pruned-diagnostics-hud.md) - independently removes MoQ Boy HUD plumbing
- [Try and promote hang.live](/quest/m2/try-hang-live.md) - maintainer live-device validation of hang.live without MoQ Boy
