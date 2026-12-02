# [S] Enforce color, scale, and stacking rules on peer metadata

## Goal

Untrusted peer metadata cannot trigger outbound SVG paint fetches, distort tile scale past local bounds, or overwrite the local viewer's tile stacking order.

## Plan

Decided 2026-12-01 (maintainer, `/quest-import` adversarial triage): ✅ keep in `m0` as a minimal (~10-line) privacy and stacking fix (rejected: close; rejected: building a custom color parser).

- In `app/src/room/cursor.ts:52-57`, require a resolved safe color (never relying on parse-time `CSS.supports("color", ...)` alone, which accepts `var(--missing, url(https://...))`) by rejecting CSS substitution functions and/or normalizing to a resolved concrete color value before setting SVG `fill`, blocking `<paint>` values that bypass `app/src/room/sanitize.ts`'s IP-privacy guarantee.
- Drop `z` and clamp `s` to the local gesture bounds `[0.25, 4]` (`app/src/room/gesture.ts:343-346`) once at decode in the shared `PositionShape` (`app/src/room/metadata.ts:81-86`), so window snapshots (`app/src/room/broadcast.ts:147-158`), live drag holds (`app/src/room/space.ts:397, 415`), and peer move requests (`app/src/room/peers.ts:67`) all reject untrusted `z` and out-of-range `s`. Also preserve the tile's current `z` in `Broadcast.#runLocation` (`app/src/room/broadcast.ts:147-158`) and `Gesture.revoke` (`app/src/room/gesture.ts`) so peer moves or revocations cannot restore an older local stack index.
- Add unit tests covering `url(...)` and `var(--missing, url(...))` cursor colors, and `PositionShape` stripping `z` and clamping `s` across snapshots, live datagrams, move requests, and gesture revocation.

## Closes

- [#127](https://github.com/moq-dev/hang.live/issues/127)
