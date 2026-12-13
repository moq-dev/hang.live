The Hono API on Cloudflare Workers (`@hang/api`): a stateless signer of MoQ relay tokens, holding no accounts or storage.

- `room.ts` owns the join and external routes and signs grants with `RELAY_SECRET`; `health.ts` reports the API is up.
- `client.ts` is the browser-safe entry the app imports at runtime; keep Worker-only imports out of it.
- Room tokens are signed with `@moq/auth` and expire; the app renews them through the join route. `RELAY_PREFIX` scopes every token, and a participant publishes only beneath its own identity. A tab sends a random secret it holds in memory on every join, and the API derives `guest/<sha256(secret || room)>` from it, so the tab keeps its identity across renewals while no one can claim another's path; a join without a secret gets a fresh `guest/<uuid>`. A tool outside the browser, such as OBS, gets a token for a fresh `external/` identity the API mints, plus a watch-only token.
- The previous app build keeps calling the API during a deploy, so keep the join route accepting what it sends.
- Test with `bun run --cwd api test`.
