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
  and keep guest renewal tokens in memory only, dropping `AUTH_SECRET` and HMAC
  guest credentials altogether (rejected: store renewal tokens in `sessionStorage`,
  which Duplicate Tab and `window.open` without `noopener` copy and cause two
  tabs to collide on one `guest/<id>`; keep `AUTH_SECRET` HMAC guest credentials;
  drop renewal identity continuity).
- Decided 2026-12-13 (maintainer, /quest-run): ✅ identify a tab by a random
  32-byte secret it holds in module-scope memory only and sends on every join
  and renewal; the API derives `guest/<base64url(sha256(secret || room))>`, or
  mints `guest/<uuid>` without one, refuses a malformed secret with 400, and
  only signs (no JWT verification), so identity survives token expiry, sleep,
  and API blips and the path-change reload in `app/src/sup.tsx` and
  `Settings.account.guest` go away (rejected: verify the tab's previous relay
  JWT with `RELAY_SECRET` on renewal, which couples identity to token lifetime,
  forces a reload after expiry that a shorter renewal `LIFETIME` would make
  routine, and needs security-sensitive claim parsing). Supersedes the renewal
  decision above.
- ✅ Direct single-step cutover without keeping legacy account/favorites routes
  or `AUTH_SECRET` alive for a two-phase deploy (rejected: two-phase API cutover
  preserving legacy `guest` credentials and `/account/info` + `/fave/all`).
  During rollout, the stateless join route ignores any legacy `guest` field so
  new joins from older builds succeed, and any pre-cutover tab already in a call
  reloads once into the new build on renewal (`app/src/sup.tsx:76`).

Implementation:

- **Stateless API (`api/`)**:
  - Delete `api/src/{account,auth,avatar,fave,oauth,storage,tables,database,context,util}.ts`,
    D1 migrations under `api/migrations/`, Drizzle config/dependencies, `jose`,
    and the corresponding API tests.
  - Keep `api/` as a minimal stateless relay-token signer
    (`api/src/{index,room,health,rpc,client}.ts`, dropping unused `withForm`/
    `withQuery` helpers and moving `randomName`/`randomAvatar` to `app/`):
    `POST /room/:room/join`, `POST /room/:room/external`, and `GET /health`.
  - On `POST /room/:room/join`: accept an optional current `token` (the tab's
    existing MoQ relay JWT) and ignore any unknown legacy fields such as
    `guest`. When `token` is present, verify it against `RELAY_SECRET` using
    `@moq/auth` and confirm its scope matches `room` and a single `guest/<id>`
    publish path, then re-sign a fresh grant for that same `guest/<id>`. When
    absent or invalid/expired, mint a fresh `guest/<uuid>` and return a signed
    grant (avoiding a 401 loop on expired tabs while guaranteeing no client can
    claim another peer's path).
  - Remove D1 (`DB`), R2 (`PUBLIC`), `AUTH_SECRET`, `R2_PUBLIC_URL`, and
    Google/Discord/Apple OAuth vars/bindings from `api/wrangler.jsonc`,
    `api/worker-configuration.d.ts`, `justfile`, `.github/workflows/`, and
    `CONTRIBUTING.md`.
- **Frontend (`app/`)**:
  - Delete `app/src/{account,home,oauth}.tsx`, `app/src/components/login.tsx`,
    account/favorite/sign-in controls in `app/src/layout/{app,web}.tsx`,
    `app/src/components/profile.tsx` account links, `app/src/sup.tsx` OAuth
    rejoin logic, `Settings.oauth`, `Settings.account.guest`, `VITE_PUBLIC_URL`,
    and the R2 bucket branch in `app/src/room/sanitize.ts`.
  - Keep editable guest display name and built-in avatar picker in
    `localStorage` (`Settings.account.name` and `Settings.account.avatar`,
    replacing any stored non-bundled R2/provider avatar URL with a bundled
    default on load and clearing retired `settings.oauth.*`/`settings.account.guest`
    keys). Keep each tab's guest renewal token strictly in memory so every new,
    duplicated, or `window.open`-ed tab starts with its own `guest/<id>`.
  - Route `/` directly to the landing view without checking `authenticated()`
    and drop `/account`, `/home`, and `/oauth/*` routes.
  - Update `app/src/privacy.tsx` to remove OAuth providers, D1, and R2.
- Verify with `just ci` and in a real browser (`just dev`): open or duplicate a
  second tab to the same `/@<room>` URL and confirm both tabs receive distinct
  `guest/<id>` identities, see each other's tiles, and renew tokens without
  reloading.

## Closes

- [#116](https://github.com/moq-dev/hang.live/issues/116)
- [#118](https://github.com/moq-dev/hang.live/issues/118)
- [#119](https://github.com/moq-dev/hang.live/issues/119)
- [#132](https://github.com/moq-dev/hang.live/issues/132)

## Related

- [Retire unused account Cloudflare resources](/quest/m1/retire-account-cloud-resources.md) - maintainer teardown of D1, R2, and OAuth secrets after deploy
- [Drop the pre-renewal join fields](/quest/m1/drop-legacy-join-url.md) - touches the same join route; supersede any remaining `fave`/`guest` fields here if this lands first
