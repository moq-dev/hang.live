# [S] Enforce color, scale, and stacking rules on peer metadata

## Goal

Untrusted peer metadata cannot trigger outbound SVG paint fetches, distort tile scale past local bounds, or overwrite the local viewer's tile stacking order.

## Plan

Decided 2026-12-01 (maintainer, `/quest-import` adversarial triage): ✅ keep in `m0` as a minimal (~10-line) privacy and stacking fix (rejected: close; rejected: building a custom color parser).

- In `app/src/room/cursor.ts:52-57`, validate/normalize `source.user.color` as a CSS `<color>` (for example via `CSS.supports("color", color)` or `style.backgroundColor` round-trip) before setting SVG `fill`, blocking `<paint>` values like `url(https://...)` that bypass `app/src/room/sanitize.ts`'s IP-privacy guarantee.
- In `app/src/room/broadcast.ts:147-158`, stop applying remote `location.z` onto local tile state so stacking order stays strictly local as documented in `app/src/room/space.ts:213,410`.
- Clamp remote tile scale `s` to the local gesture bounds `[0.25, 4]` (`app/src/room/gesture.ts:343-346`) when decoding or applying remote positions.
- Add unit tests covering `url(...)` cursor colors, remote `z` isolation, and out-of-range `s` clamping.

## Closes

- [#127](https://github.com/moq-dev/hang.live/issues/127)
