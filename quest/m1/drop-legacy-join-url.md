# [XS] Drop the pre-renewal join fields

## Goal

The join route stops serving fields that only browser tabs opened before room
token renewal read.

## Plan

Room token renewal shipped expand-first, so tabs loaded from the earlier build
kept joining while the deploy rolled out:

- `POST /room/:room/join` still returns `url`, the relay URL with the token in
  its `jwt` query (`legacyUrl` in `api/src/room.ts`).
- The app falls back to `url` when a response has no `relay` or `token`
  (`app/src/join.ts`), so a rollback of the API alone keeps rooms joinable.
- CORS allows the `Authorization` header (`api/src/rpc.ts`), which tabs signed
  in on a build with accounts still send. Remove it only once the account-free
  API from [#178](https://github.com/moq-dev/hang.live/pull/178) has been live
  in production for one `LIFETIME`, so those tabs have renewed and reloaded.

Delete all three and the `url` test in `api/test/room.test.ts`. A tab from the earlier build that is still open
then fails to join until it is reloaded. Its token expires within `LIFETIME`
(two hours) anyway, and it has no renewal.

The build that added `relay` reached production on 2026-11-27 (`just deploy`
from `4f30924`): `POST https://api.hang.live/room/x/join` returns `relay`,
`token`, and `lifetime`, and a guest joined a room in a browser.

## Scheduled

- 2026-11-28 - one full day after `4f30924`, whose join response carries
  `relay`, was deployed to `hang.live` on 2026-11-27, so open tabs from the
  earlier build have reloaded
