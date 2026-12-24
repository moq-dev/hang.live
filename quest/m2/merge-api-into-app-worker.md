# [XS] Move production onto the app Worker's room tokens and retire the API Workers

## Goal

`hang.live` signs its own room tokens, and the `api-hang-live` and `api-hang-staging` Workers are deleted.

## Plan

Decided 2026-12-13 (maintainer, `/quest-run`): ✅ fold the room-token API into the app Worker (rejected: keep the separate API Worker, which keeps CORS, two deploy steps, and API/app version skew for two signing routes).

- The code is on `main`; no deploy touches the API Workers anymore, and their last versions keep serving `api.hang.live` and `api.new.hang.live`.
- Tabs loaded from earlier builds keep renewing there for as long as they stay open, and never reload. A tab still open when its API Worker is deleted drops when its token expires and recovers on reload.
- Rolling `hang.live` back past the release that switches it (to version `56c13fad` or older) also needs `api.hang.live`.
- Deleting the Workers also retires what let `just ship` check pages from those releases: `legacy` in `app/test/smoke.ts` with its `api.hang.live` route. Delete it in the PR that deletes this quest.

## Waiting

- Maintainer (action): once `hang.live` signs its own tokens and the request logs of `api-hang-live` and `api-hang-staging` show no more `/room/*/join` calls, delete both: `bun wrangler delete --name api-hang-live` and `bun wrangler delete --name api-hang-staging`. Check: `https://api.hang.live/health` and `https://api.new.hang.live/health` no longer answer, and `just smoke https://hang.live` passes. Delete this quest then.

## Required

- [Ship every merge to production](/quest/m2/ship-every-merge.md) - its first production deploy moves `hang.live` onto its own signer
