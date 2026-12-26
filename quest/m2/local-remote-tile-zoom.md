# [S] Make remote tile zoom local-only and stop zoom-animation target thrash

## Goal

Decouple zoom (`s`) on remote tiles from peer move requests and Remote Control `locked()` guards so every viewer can zoom into any shared screen or camera locally—upgrading their own `@moq/watch` simulcast rung without moving or resizing the tile for everyone else—and drive `Broadcast.#runTarget` from the settled zoom (`position.s`) instead of the 60 Hz animated `this.zoom` signal.

Non-goals: per-tile manual rendition pickers or per-tile `Audio only` overrides, dynamic per-tile QUIC video priority scaling, tile-relative `hang/live.json` pointer coordinates, replacing `@moq/room` `Local`'s upstream screen-share encoder ladder ([moq-dev/moq#14343](https://github.com/moq-dev/moq/issues/14343)), or removing shared remote `(x, y)` tile dragging (kept per [audit-code.md](/quest/m3/audit-code.md)).

## Plan

Decided 2026-12-26 (maintainer, `/quest-plan` and adversarial prune):
- ✅ Make wheel and two-finger pinch zoom (`s`) strictly local on every remote (`"watch"`) tile—including `locked()` tiles—while keeping one-finger/mouse `(x, y)` dragging remote-movable, and cut the originally planned per-tile rendition/`Audio only` picker, dynamic QUIC priority scaling, and `hang/live.json` tile-relative pointer extension (rejected: resizing or moving a peer's tile room-wide on zoom/pinch; adding manual ABR/priority UI and new `hang/live.json` pointer fields when local zoom already drives automatic `@moq/watch` simulcast selection).
- ✅ Ignore remote `location.s` unconditionally on `"watch"` tiles (meaning an owner's resize of their own tile no longer resizes it for viewers; every viewport already auto-scales via `Space.#runScale` and viewers zoom locally as needed) rather than tracking a per-tile "has zoomed locally" flag or multiplying remote `s` by a separate local zoom factor (rejected: hidden per-tile override state and letting a presenter's desktop resize blow up a mobile viewer's screen).
- ✅ Drive `Broadcast.#runTarget` from a computed over settled `this.position.s` instead of 60 Hz animated `this.zoom` so `source.video.target` updates once per `position.s` change, with zero updates from the 60 Hz easing animation in `Broadcast.step()` (rejected: keeping `#runTarget` subscribed to `this.zoom` or adding a debounce timer).

Implementation guidance:
- **Local-only zoom on remote tiles (`app/src/room/gesture.ts`, `app/src/room/broadcast.ts`, `app/src/room/space.ts`, `app/src/settings.tsx`)**:
  - In `Gesture.wheel` (`app/src/room/gesture.ts:132-151`): when `tile.source.role === "watch"`, allow wheel zoom even when `locked(tile)` is true, updating local `tile.position.s` and `deform.zoom` without calling `#begin(tile)` or `#publish(tile)`. In `Space.#onMouseWheel` (`app/src/room/space.ts:195-196`), drop the `if (Gesture.locked(broadcast))` `not-allowed` cursor branch so locked remote tiles show `zoom-in`/`zoom-out` when wheeled.
  - In two-finger pinch (`#pinchStart` at `app/src/room/gesture.ts:169-182`, `touchMove` at `194-205`, `touchEnd` at `221-231`): allow pinching every `"watch"` tile (locked or unlocked) to adjust local `s` only—skip `#place` `(x, y)` translation during two-finger pinch on `"watch"` tiles, avoid calling `#publish` when ending a pinch-only gesture that did not drag `(x, y)` (still publishing if an unlocked one-finger drag preceded the pinch), and end the gesture immediately in `touchEnd` when the first finger lifts from a `"watch"` pinch (locked or unlocked) so a staggered release never falls into one-finger dragging and moves the tile for everyone else.
  - In `Gesture.#publish` (`app/src/room/gesture.ts:323-342`) and `Space.#stream` (`app/src/room/space.ts:471-473`): omit `s` when sending remote peer move requests (`Peers.request`) and live peer drag datagrams (`carrier.location.live.peer`)—sending `{ x: position.x, y: position.y }` only—so dragging a zoomed remote tile never resizes it for other viewers.
  - In `Broadcast.#runLocation` (`app/src/room/broadcast.ts:144-150`), `Space.#runHeld` (`app/src/room/space.ts:422, 439-442`), and `Gesture.revoke` (`app/src/room/gesture.ts:273`): preserve `s: prev.s` on `"watch"` tiles so remote snapshots, peer drags, and rejected-move rollbacks never overwrite a viewer's local zoom.
  - Update the Remote Control description in `app/src/settings.tsx:188` from `"Allow others to drag/resize your camera"` to `"Allow others to move your camera"`.
- **Settled zoom in `Broadcast.#runTarget` (`app/src/room/broadcast.ts:159-168`)**:
  - Subscribe `#runTarget` to a `this.signals.computed((effect) => effect.get(this.position).s)` instead of `this.zoom`, so dragging `(x, y)` or animating `this.zoom` every physics step never churns `source.video.target`.
- **Tests**:
  - Update the three existing tests this intentionally reverses: `app/src/room/gesture.test.ts:196` (lifting one pinch finger on a `"watch"` tile ends the pinch without handing off to a one-finger drag or publishing `(x, y)`), `app/src/room/gesture.test.ts:247` (locked wheel zoom now updates local `s` without emitting a move), and `app/src/room/space.test.ts:145` (remote `live.window.s` no longer overwrites a viewer's tile scale; test `(x, y)` pending-return cancellation and local `s` preservation separately).
  - Add deterministic unit tests (`Manual` clock) covering local-only remote wheel and pinch zoom on both unlocked and `locked()` tiles (no `(x, y)` translation, no `Peers.request`, and no live `s` emitted; lifting one finger from either a locked or unlocked `"watch"` pinch ends the gesture without dragging, while an unlocked one-finger drag that transitioned into a pinch still publishes its pre-pinch `(x, y)`), `Space.#onMouseWheel` showing `zoom-in`/`zoom-out` on a locked tile, `s` preservation across remote snapshots, `#runHeld` rollbacks, and `Gesture.revoke`, and `Broadcast.#runTarget` emitting once per `position.s` change with zero updates across `Broadcast.step()` easing ticks.

## Related

- [Per-peer tile volume and local mute controls](/quest/m2/per-peer-volume-and-mute.md)
- [moq-dev/moq#14343](https://github.com/moq-dev/moq/issues/14343) - upstream `@moq/room` `Local` support for `onDemand: "all"` and high-res/60fps screen-share renditions
