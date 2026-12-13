# [S] Adopt @moq/room headless roster for participant discovery

## Goal

`app/src/room/index.ts` discovers remote participants, their kinds, and their
broadcast paths through `@moq/room`'s exported headless roster instead of
reimplementing raw `origin.announced()` capture parsing.

## Plan

- Today `app/src/room/index.ts:63-103` reimplements broadcast discovery because
  `@moq/room`'s `Room` creates a canvas-backed `Watch.Player` per remote
  broadcast that Hang's WebGL renderer does not want.
- Once upstream `moq-dev/moq` ships `quest/0.22.x/room-roster.md` and the
  `moq/` pin is bumped:
  - Replace the custom `origin.announced()` loop in `app/src/room/index.ts`
    with `@moq/room`'s headless roster, keeping Hang's single `WatchBroadcast`
    pipeline per remote broadcast.
  - Reuse the roster's grouped participant identities for badge counts and peer
    listings.
  - Verify join/leave, screen share, reconnect, and alias transitions with
    `just ci` and a two-tab local test (`just dev`).

## Waiting

- moq-dev/moq: headless room roster ([moq-dev/moq `quest/0.22.x/room-roster.md`](https://github.com/moq-dev/moq/blob/main/quest/0.22.x/room-roster.md) on `moq-dev/moq` `main`) lands and is bumped into Hang's `moq/` pin. Check: `quest/0.22.x/room-roster.md` is deleted on `moq-dev/moq` `main` and the bumped `moq/js/room/src/` exports a headless roster that discovers participants without constructing `Watch.Player`.

## Related

- [Derive room badge count from participant identities](/quest/m1/room-identity-presence.md) - can simplify onto the roster's participant identities once adopted
- [List the room's peers for screen readers](/quest/m1/room-peer-list.md) - can read participants directly from the roster
