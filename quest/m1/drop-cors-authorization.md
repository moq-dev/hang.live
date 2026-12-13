# [XS] Stop allowing the Authorization header in the API's CORS

## Goal

The API's CORS policy allows only `Content-Type`, so no request header survives from the build with accounts.

## Plan

- CORS still allows `Authorization` (`api/src/rpc.ts`) because tabs signed in on a build with accounts send it. Keeping it lets their next renewal reach the account-free API, get a fresh guest, and reload into the new build. [#178](https://github.com/moq-dev/hang.live/pull/178) kept it when it removed accounts.
- Remove it once the account-free API has been live in production for one `LIFETIME` (two hours, `api/src/room.ts`), so those tabs have renewed and reloaded. A signed-in tab still open after that fails its next renewal's preflight and recovers on reload.

## Required

- [Finish staging and ship the first release](/quest/m1/deploy-staging-and-release.md) - the account-free API must reach production first

## Related

- [Serve the room-token routes from the app Worker](/quest/m1/merge-api-into-app-worker.md) - removes CORS entirely, which would make this quest moot
