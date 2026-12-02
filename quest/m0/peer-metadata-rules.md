# [S] Enforce color, scale, and stacking rules on peer metadata

## Goal

Untrusted peer metadata cannot trigger outbound SVG paint fetches, distort tile scale past local bounds, or overwrite the local viewer's tile stacking order.

## Plan

Decided 2026-12-01 (maintainer, `/quest-import` adversarial triage): ✅ keep in `m0` as a minimal (~10-line) privacy and stacking fix (rejected: close; rejected: building a custom color parser).

- In `app/src/room/cursor.ts:52-57`, validate/normalize `source.user.color` as a CSS `<color>` (for example via `CSS.supports("color", color)` or `style.backgroundColor` round-trip) before setting SVG `fill`, blocking `<paint>` values like `url(https://...)` that bypass `app/src/room/sanitize.ts`'s IP-privacy guarantee.
- Drop `z` and clamp `s` to the local gesture bounds `[0.25, 4]` (`app/src/room/gesture.ts:343-346`) once at decode in the shared `PositionShape` (`app/src/room/metadata.ts:81-86`), so window snapshots (`app/src/room/broadcast.ts:147-158`), live drag holds (`app/src/room/space.ts:397, 415`), and peer move requests (`app/src/room/peers.ts:67`) all reject untrusted `z` and out-of-range `s`. Also have `Broadcast.#runLocation` (`app/src/room/broadcast.ts:147-158`) preserve the tile's current `z` when applying placement so peer moves merged over a saved local `z` (`app/src/room/gesture.ts:301-308`, `app/src/room/peers.ts:63-67`) cannot restore an older stack index.
- Add unit tests covering `url(...)` cursor colors and `PositionShape` stripping `z` and clamping `s` across snapshots, live datagrams, and move requests.

## Closes

- [#127](https://github.com/moq-dev/hang.live/issues/127)
