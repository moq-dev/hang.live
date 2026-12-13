# [M] Serve the room-token routes from the app Worker

## Goal

The app Worker at `hang.live` serves `/room/:room/join` and `/room/:room/external` ahead of its static assets, so the app and its token signer deploy and roll back as one version from one origin, and the separate `api.hang.live` Worker retires.

## Plan

- Found by the `quest review` tiebreaker on [#178](https://github.com/moq-dev/hang.live/pull/178): after that PR, `api/` is two stateless signing routes plus `/health`, yet it still runs as its own Worker on its own origin, with an `APP_URL` CORS allowlist (`api/src/rpc.ts`), `VITE_API_URL` in three env files, a second `wrangler.jsonc` and custom domain, the API-then-app ordering and two rollback commands in `just ship`, and the "new app against a rolled-back API" skew [#178](https://github.com/moq-dev/hang.live/pull/178) documents.
- Give `app/wrangler.jsonc` a `main` script that routes `/room/*` (and `/health`) to the Hono router and everything else to the assets binding, with `RELAY_SECRET`, `RELAY_PREFIX`, and `RELAY_URL` moved onto the app Worker. Then drop the CORS middleware, `VITE_API_URL`, the API's wrangler config, and its deploy and rollback steps.
- Keep `api.hang.live` answering the join route until tabs loaded from builds that call it have renewed and reloaded (one `LIFETIME` in production), then delete the API Worker and its custom domain.

## Waiting

- Maintainer: should Hang fold the room-token API into the app Worker? This removes the cross-origin API, CORS, and a whole deploy step, and makes API/app version skew impossible. In exchange it changes the deploy topology and needs a transition period where both origins serve the join route.
  - Fold it in (Recommended) - one Worker, one version, one rollback, and far less deploy and CORS machinery for two signing routes
  - Keep the separate API Worker - no topology change, at the cost of keeping CORS, two deploy steps, and the skew between them

## Related

- [Load the app across a deploy's version skew](/quest/m1/deploy-version-skew.md) - the same deploy path; a single Worker changes what skew remains
- [Verify which API Worker version answered after deploy](/quest/m1/verify-api-version.md) - becomes moot if the API Worker retires
