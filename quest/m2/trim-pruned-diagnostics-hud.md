# [S] Trim pruned diagnostics export, wall-clock latency, and MoQ Boy telemetry

## Goal

Reconcile `main` with the 2026-12-26 prune ([m2 README](/quest/m2/README.md),
[#279](https://github.com/moq-dev/hang.live/pull/279)) by removing the pruned
parts of [#261](https://github.com/moq-dev/hang.live/pull/261) that landed
after it: the JSON diagnostics export and URL/token redactor, the uncalibrated
wall-clock latency estimator, and MoQ Boy HUD plumbing. Keep the clock-free
playout latency readout (`buf X ms · ~Y ms live`) and the transport metrics in
`NetworkDebug`.

## Plan

Decided 2026-12-27 (delegated by maintainer, `/quest-plan` following first-principles audit):

- ✅ Delete `app/src/room/diagnostics.ts` (JSON export, URL/token redactor, and
  `wallDelta` wall-clock estimator), the `"Copy diagnostics"` button,
  `Video.wallDeltaMs`, and MoQ Boy HUD plumbing while keeping the clock-free
  `buf X ms · ~Y ms live` playout readout and `NetworkDebug` transport counters
  (rejected: reverting `#261` wholesale and losing the useful clock-free playout
  delay and `QUIC`/`WS` transport status; keeping `diagnostics.ts` despite the
  2026-12-26 prune decision).

Implementation guidance:

- Delete `app/src/room/diagnostics.ts`.
- In `app/src/room/debug.ts`:
  - Inline the two small helpers that remain used (`datagrams()` and
    `counters()`), plus the clock-free playout latency readout
    (`buf X ms · ~Y ms live` using `delay + rtt / 2`, omitting the `· ~Y ms live`
    part whenever `rtt` is `undefined` or `rtt.isZero()` because zero means no
    round trip was measured).
  - Remove `"Copy diagnostics"` (`#share`, `copy()`, `COPIED`), `Debug.tile()`,
    and the `tiles` parameter of `NetworkDebug` (and `Space.debugs` in
    `app/src/room/space.ts` and `app/src/sup.tsx`).
  - Remove the `estimatedWallDeltaMs` row in `Debug.#delivery`.
  - Remove MoQ Boy HUD support (`PLAY`, `top-12`, `covers()`, `role === "game"`
    branches in `Debug`, `NetworkDebug` `mousedown` game-focus guard, and the
    `Settings.debug.tracks` caption-hide check in `app/src/room/cabinet.ts` if
    `/quest/m2/drop-embedded-moq-boy.md` has not landed yet). If `Game` still
    exists when this quest runs, have `Debug` skip `source.role === "game"` as
    `#238` originally did and drop `Game.connection`, `Game.feedback()`,
    `Game.delay`, and `Game.catalog`.
- In `app/src/room/video.ts`: remove `wallDeltaMs`, `#measured`, `#measure()`,
  and the `wallDelta` import.
- In `app/src/room/watch.ts`: turn the public `catalog` field into a
  constructor-local `const catalog` passed to `consumeExtras` (no external
  caller remains once `Video.#measure()` is gone).
- Update `app/src/room/debug.test.ts` to drop tests for `wallDelta`,
  `diagnostics()` JSON export, and game-tile HUD while keeping coverage for the
  clock-free `buf / ~live` readout (including verifying through the tile's
  rendered text that `~Y ms live` is omitted when `rtt` is undefined or zero),
  transport status/counters, and health grades.

## Related

- [Adopt upstream @moq/watch player state and quality in the Inspect MoQ HUD](/quest/m2/adopt-moq-ui-health-hud.md) - trims `debug.ts` further once upstream telemetry lands
- [Drop the embedded MoQ Boy game](/quest/m2/drop-embedded-moq-boy.md) - removes `Game` and `Cabinet` altogether; both quests are independently landable
