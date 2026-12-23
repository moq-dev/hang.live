# [S] Adopt @moq/room headless roster for participant discovery

## Goal

`app/src/room/index.ts` discovers remote participants, their kinds, and their
broadcast paths through `@moq/room`'s exported headless roster instead of
reimplementing raw `origin.announced()` capture parsing.

## Plan

- Today `app/src/room/index.ts:63-103` reimplements broadcast discovery because
  `@moq/room`'s `Room` creates a canvas-backed `Watch.Player` per remote
  broadcast that Hang's WebGL renderer does not want.
- The `moq/` pin exports `Roster` from `@moq/room`, which discovers participants
  without a `Watch.Player`:
  - Replace the custom `origin.announced()` loop in `app/src/room/index.ts`
    with `@moq/room`'s headless roster, keeping Hang's single `WatchBroadcast`
    pipeline per remote broadcast.
  - Reuse the roster's grouped participant identities for badge counts and peer
    listings, replacing `Room.presence` (`app/src/room/presence.ts`).
  - Verify join/leave, screen share, reconnect, and alias transitions with
    `just ci` and a two-tab local test (`just dev`).

## Related

- [List the room's peers for screen readers](/quest/m1/room-peer-list.md) - can read participants directly from the roster
