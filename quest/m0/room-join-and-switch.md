# [M] Show join failures and retire the previous connection when switching rooms

## Goal

Joining a room from Create, Favorites, or a room switch never traps the user in `<App>` without an error or retry path, and switching rooms always retires the previous room's connection and identity before awaiting the new grant.

## Plan

Decided 2026-12-01 (maintainer, `/quest-import` adversarial triage): ✅ keep in `m0` as a primary room-join reliability fix (rejected: close or over-engineer a heavy state machine).

- Gate `<App>` admission in `app/src/sup.tsx` on having an admitted room session rather than `local.camera.enabled` alone, because `app/src/components/create.tsx:43` and `app/src/home.tsx:232-234` set `Local.join.set(true)` before navigating.
- In `Sup`'s room/auth effect (`app/src/sup.tsx:50-93`), clear the previous `connection.url`, tokens, and `local.identity` immediately when `props.room` or auth changes so a failed switch from `/@roomA` to `/@roomB` never leaves the old room connected and publishing.
- Surface both `/room/:room/join` grant errors and terminal dial failures (`connection.error`, scoped to the active join attempt so a dial error is only shown after the active attempt has received a grant and its dial has failed, never from a stale `connection.error` left after URL clearing while a fresh grant is pending) with an actionable Retry control on the active join/room surface, ensuring Retry restarts the dial even when the refreshed grant returns the same relay URL.
- Add targeted tests covering failed Create/Favorite join and failed room switching.

## Closes

- [#115](https://github.com/moq-dev/hang.live/issues/115)
