# [XS] Move production onto the app Worker's room tokens and retire the API Workers

## Goal

`hang.live` signs its own room tokens, as `new.hang.live` already does, and the `api-hang-live` and `api-hang-staging` Workers are deleted.

## Plan

Decided 2026-12-13 (maintainer, `/quest-run`): ✅ fold the room-token API into the app Worker (rejected: keep the separate API Worker, which keeps CORS, two deploy steps, and API/app version skew for two signing routes).

- The code is on `main`; no deploy touches the API Workers anymore, and their last versions keep serving `api.hang.live` and `api.new.hang.live`.
- Tabs loaded from earlier builds keep renewing there for as long as they stay open, and never reload. A tab still open when its API Worker is deleted drops when its token expires and recovers on reload.
- `hang-live` needs `RELAY_SECRET` before a build with the signer deploys there, or the deploy fails before anything changes. The key is `hang-live-relay-key` in `bws` (project `Deploy`), checked on 2026-12-23 against a live token.
- Rolling `hang.live` back past the release that switches it also needs `api.hang.live`.

## Waiting

- Maintainer (action): once `hang.live` signs its own tokens and the request logs of `api-hang-live` and `api-hang-staging` show no more `/room/*/join` calls, delete both: `bun wrangler delete --name api-hang-live` and `bun wrangler delete --name api-hang-staging`. Check: `https://api.hang.live/health` and `https://api.new.hang.live/health` no longer answer, and `just smoke https://hang.live` passes. Delete this quest then.

## Required

- [Ship every merge to production](/quest/m2/ship-every-merge.md) - its first production deploy moves `hang.live` onto its own signer
