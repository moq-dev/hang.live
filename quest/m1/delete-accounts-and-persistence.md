# [L] Delete accounts, persistence, and favorites; stateless token Worker and per-tab guest identity

## Goal

Hang operates with no accounts, OAuth, D1 database, R2 uploads, or server-side
favorites. `api/` is a stateless Cloudflare Worker that signs MoQ relay tokens
with `RELAY_SECRET` alone (dropping `AUTH_SECRET`), and every browser tab gets
its own guest identity so opening a second tab in the same room works out of
the box.

## Plan

Decided 2026-12-12 (maintainer, `/quest-plan`):

- ✅ Delete accounts, OAuth, D1, R2, and favorites completely; keep shareable
  room URLs and client-side guest display names and built-in avatars
  (rejected: keep a `localStorage` recent-rooms list).
- ✅ Verify a tab's existing MoQ relay JWT with `RELAY_SECRET` on token renewal
  and keep guest identity per-tab (in memory or `sessionStorage`), dropping
  `AUTH_SECRET` and HMAC guest credentials altogether (rejected: keep
  `AUTH_SECRET` HMAC guest credentials in `sessionStorage`; drop renewal
  identity continuity and reload on expiry).

Implementation:

- **Stateless API (`api/`)**:
  - Delete `api/src/{account,auth,avatar,fave,oauth,storage,tables,database}.ts`,
    D1 migrations under `api/migrations/`, Drizzle config/dependencies, and the
    corresponding API tests.
  - Keep `api/src/{index,room,health,rpc,client,context,util}.ts` (shrunk to
    stateless relay-token signing: `POST /room/:room/join`,
    `POST /room/:room/external`, and `GET /health`).
  - On `POST /room/:room/join`: accept an optional current `token` (the tab's
    existing MoQ relay JWT). When present, verify it against `RELAY_SECRET`
    using `@moq/auth` and confirm its scope matches `room` and a single
    `guest/<id>` publish path, then re-sign a fresh grant for that same
    `guest/<id>`. When absent or invalid/expired, mint a fresh `guest/<uuid>`
    and return a signed grant (avoiding a 401 loop on expired tabs while
    guaranteeing no client can claim another peer's path).
  - Remove D1 (`DB`), R2 (`PUBLIC`), `AUTH_SECRET`, `R2_PUBLIC_URL`, and
    Google/Discord/Apple OAuth vars/bindings from `api/wrangler.jsonc`,
    `api/worker-configuration.d.ts`, `justfile`, `.github/workflows/`, and
    `CONTRIBUTING.md`.
- **Frontend (`app/`)**:
  - Delete `app/src/{account,home,oauth}.tsx`, `app/src/components/login.tsx`,
    account/favorite/sign-in controls in `app/src/layout/{app,web}.tsx`,
    `app/src/components/profile.tsx` account links, `app/src/sup.tsx` OAuth
    rejoin logic, `Settings.oauth`, and `Settings.account.guest` in
    `localStorage`.
  - Keep editable guest display name and built-in avatar picker in
    `localStorage` (`Settings.account.name` and `Settings.account.avatar`) and
    keep per-tab guest renewal token in memory (or `sessionStorage` so a page
    reload keeps the tab's identity while a new tab always starts fresh).
  - Route `/` directly to the landing view without checking `authenticated()`
    and drop `/account`, `/home`, and `/oauth/*` routes.
  - Update `app/src/privacy.tsx` to remove OAuth providers, D1, and R2.
- Verify with `just ci` and in a real browser (`just dev`): open two tabs to
  the same `/@<room>` URL and confirm both tabs receive distinct `guest/<id>`
  identities, see each other's tiles, and renew tokens without reloading.

## Related

- [Retire unused account Cloudflare resources](/quest/m1/retire-account-cloud-resources.md) - maintainer teardown of D1, R2, and OAuth secrets after deploy
- [Drop the pre-renewal join fields](/quest/m1/drop-legacy-join-url.md) - touches the same join route; supersede any remaining `fave`/`guest` fields here if this lands first
