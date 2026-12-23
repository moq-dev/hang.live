# [XS] Move production onto the app Worker's room tokens and retire the API Workers

## Goal

`hang.live` signs its own room tokens, as `new.hang.live` already does, and the `api-hang-live` and `api-hang-staging` Workers are deleted.

## Plan

Decided 2026-12-13 (maintainer, `/quest-run`): ✅ fold the room-token API into the app Worker (rejected: keep the separate API Worker, which keeps CORS, two deploy steps, and API/app version skew for two signing routes).

- The code is on `main`; no deploy touches the API Workers anymore, and their last versions keep serving `api.hang.live` and `api.new.hang.live`.
- Tabs loaded from earlier builds keep renewing there for as long as they stay open, and never reload. A tab still open when its API Worker is deleted drops when its token expires and recovers on reload.
- Rolling `hang.live` back past the release that switches it also needs `api.hang.live`.

## Waiting

- Maintainer (action): before merging the next release PR, give the `hang-live` Worker the relay key: `cd app && bun wrangler secret put RELAY_SECRET --env live`, then paste it. `api-hang-live` holds the current key but Cloudflare never shows it again, so use your own copy or mint another key that cdn.moq.dev trusts for `hang`, keeping the old one valid until `api-hang-live` is deleted. Do it after the last deploy of an older build to `hang-live`, since those builds have no script and their deploy drops the secret. Check: `bun wrangler secret list --env live` lists `RELAY_SECRET`. Without it the release's deploy fails before anything changes; set it and rerun the deploy.
- Maintainer (action): once `hang.live` runs that release and the request logs of `api-hang-live` and `api-hang-staging` show no more `/room/*/join` calls, delete both: `bun wrangler delete --name api-hang-live` and `bun wrangler delete --name api-hang-staging`. Check: `https://api.hang.live/health` and `https://api.new.hang.live/health` no longer answer. Delete this quest then.

## Related

- [Retire unused account Cloudflare resources and secrets](/quest/m1/retire-account-cloud-resources.md) - deleting the API Workers deletes their retired secrets too
