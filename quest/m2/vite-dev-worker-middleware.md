# [S] Run room-token routes in Vite dev middleware and drop Wrangler from local dev

## Goal

Serve `POST /room/:room/join` and `POST /room/:room/external` directly inside Vite's dev server by calling `app/worker/room.ts` in-process, cutting `just dev` from four processes (`app`, `worker`, `relay`, `auth`) to three (`app`, `relay`, `auth`), removing the port-3000 proxy and dummy `app/dist` setup, and enabling browser/dev workflows to exercise real room-token routes without Wrangler/Miniflare.

Non-goals: changing how production deploys to Cloudflare Workers (`app/worker/index.ts`, `app/wrangler.jsonc`'s `env.live`, `just package`/`just ship`), importing `@moq/room` into `app/worker/room.ts` (kept browser-free per [audit-code.md](/quest/m3/audit-code.md)), or dropping `moq auth serve` in `dev/` (`moq-relay` only supports HTTP `auth.url` or unauthenticated `auth.public` in `moq/rs/moq-relay/src/auth.rs`, so keeping `moq auth serve` preserves real JWT verification in local dev).

## Plan

Decided 2026-12-26 (structural simplification audit):
- ✅ Mount `app/worker/room.ts` (`Room.route`) directly via a Vite `configureServer` middleware plugin instead of running `bun wrangler dev` (Miniflare + `workerd` + Node 24) as a fourth local-dev process (rejected: keeping `just app worker` in `just dev`; migrating to `@cloudflare/vite-plugin`, which still pulls Miniflare/workerd into local dev even though `app/worker/room.ts` uses zero Cloudflare-specific APIs).
- ✅ Delete the standalone `just app worker` recipe and `app/wrangler.jsonc`'s `dev.port` block completely rather than retaining an unused Miniflare dev path (rejected: keeping `just app worker` outside `just dev` for local Workers parity checks, which would keep `nodejs_24` and the dummy `mkdir -p dist` workaround alive for a 12-line pass-through in `app/worker/index.ts` that `app/worker/room.test.ts` and `just ship`'s preview-URL smoke already cover).
- Note on repo state: `api/` (Hono/Drizzle/D1/R2) and `native/` (Tauri) were already retired in `m1`/`m2`, leaving `app/worker/room.ts` as a pure Web Standard Fetch + Web Crypto + `@moq/auth` route handler that already runs directly in Bun under `bun test worker`.

Implementation guidance:
- **In-process Vite room-token plugin (`app/dev/room-tokens.ts`, `app/vite.config.ts`)**:
  - Add a dedicated Vite dev plugin helper at `app/dev/room-tokens.ts` (outside `app/src/**` and `app/worker/**` so `biome.jsonc`'s import boundaries stay untouched) and wire it into `app/vite.config.ts`; its `configureServer(server)` hook intercepts requests matching `/room/`:
    - Loads `Room.route` from `./worker/room.ts` (via `server.ssrLoadModule` or direct import so edits to `app/worker/room.ts` and `app/src/protocol.ts` take effect without restarting dev).
    - Reads `RELAY_URL` and `RELAY_PREFIX` from `app/wrangler.jsonc`'s top-level `vars` (single source of truth, overridable by `process.env.RELAY_URL` / `process.env.RELAY_PREFIX`), and reads `RELAY_SECRET` from `process.env.RELAY_SECRET` or lazily from `../dev/root.jwk` on disk (failing loud with HTTP `503` and a clear plain-text message naming `just dev auth-key` if the key file is missing).
    - Converts the incoming HTTP request (`method`, full origin URL, headers, body buffer for `POST`) into a Web Standard `Request`, calls `Room.route(request, env)`, passes through to `next()` when it returns `undefined`, and copies status, headers, and body from the `Response` otherwise.
  - Remove `server.proxy` (`"^/room/": "http://localhost:3000"` at `app/vite.config.ts:46`).
- **Simplify local dev orchestration (`dev/justfile`, `app/justfile`, `app/wrangler.jsonc`, `README.md`, `CONTRIBUTING.md`)**:
  - In `dev/justfile:9-13`, remove `"just app worker"` from `concurrently` so `just dev` starts only `app`, `relay`, and `auth`.
  - Update `README.md` and `CONTRIBUTING.md` where they describe the four `just dev` processes (`app`, `worker`, `relay`, `auth`).
  - Remove the `worker` recipe from `app/justfile:18-21` (including its `mkdir -p dist` workaround) and `"dev": { "port": 3000 }` from `app/wrangler.jsonc:25-28`.
- **Check whether `nodejs_24` can be dropped from `flake.nix` (`flake.nix:58-60`)**:
  - `flake.nix` explicitly documents that `nodejs_24` was added solely because Wrangler's local dev server refuses to run under Bun.
  - Because `app/justfile:14` runs `bun vite dev` without `--bun`, dropping `nodejs_24` can also change Vite's local dev runtime from Node to Bun. Before removing `nodejs_24` from `flake.nix`, verify **both** that `just dev` starts cleanly and completes a real room join through the new Vite token middleware without `nodejs_24` on `PATH` (or update `app/justfile` to `bunx --bun vite dev` if needed) **and** that `just ship`'s remaining `bun wrangler` subcommands (`versions upload`, `versions deploy`, `deployments status`, `rollback`, `triggers deploy`) work under Bun without Node; if either still requires Node, keep `nodejs_24` and update the comment in `flake.nix` to name the exact caller.
- **Type-checking and tests (`app/dev/room-tokens.test.ts`, `app/tsconfig.json`, `app/package.json`, `scripts/check-public-types.ts`)**:
  - Add `"dev"` to `app/tsconfig.json`'s `include` and to `scripts/check-public-types.ts`'s `include` so `app/dev/room-tokens.ts` is type-checked against both workspace sources and published `@moq/*` declarations.
  - Add unit tests in `app/dev/room-tokens.test.ts` exercising the Vite dev middleware directly (`POST /room/:room/join`, `POST /room/:room/external`, invalid room `400`, non-`/room/` fallthrough to `next()`, and missing key file returning `503`), and add `bun test dev` to `app/package.json`'s `test` script so `just check` / `just ci` (`app-test`) always executes them.

## Related

- [Audit build and CI cost](/quest/m3/audit-cost.md)
- [Audit the docs](/quest/m3/audit-docs.md)
