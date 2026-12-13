# [S] Adopt @moq/json ephemeral datagram and initial-window primitives

## Goal

`app/src/room/metadata.ts` delegates ephemeral datagram state (live cursors and
active drags) and chat window history/live event handling to `@moq/json`
primitives instead of reimplementing repeat/expiry/sequence filtering and raw
group frame decoding in Hang.

## Plan

- Keep Hang's own spatial-placement schemas and remote-drag negotiation
  (`handle`, `applied`, `peers.positions`) in `app/src/room/metadata.ts`.
- Once [moq-dev/moq#11493](https://github.com/moq-dev/moq/issues/11493) lands
  and the `moq/` pin is bumped:
  - Replace `serveLive` and `subscribeLive` (`app/src/room/metadata.ts:289-510`)
    with `@moq/json`'s ephemeral datagram primitive (periodic repeat, silence
    expiry, monotonic sequence filtering, per-datagram schema validation).
  - Replace `subscribeMessages`'s raw `Json.Window.Decoder` loop
    (`app/src/room/metadata.ts:530-595`) with `@moq/json`'s initial-window vs
    live-event consumer API.
  - Keep existing unit tests in `app/src/room/metadata.test.ts` green and verify
    live cursor/drag and late-join chat behavior in `just ci`.

## Waiting

- moq-dev/moq: [moq-dev/moq#11493](https://github.com/moq-dev/moq/issues/11493) - add ephemeral datagram state and initial-window vs live-event primitives to `@moq/json`. Check: `moq-dev/moq#11493` is closed and the bumped `moq/` pin exports both primitives from `@moq/json`.
