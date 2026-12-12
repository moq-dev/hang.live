# [S] Verify which API Worker version answered after deploy

## Goal

`/health` reports the running API Worker's Cloudflare version ID, and `just verify` polls it until the API answers with the version just deployed, naming the API Worker on failure.

## Plan

Decided 2026-12-06 (maintainer, /quest-run triage): ✅ plan in `m1`, size `S` (rejected: Close).
Decided 2026-12-06 (maintainer, /quest-run triage): ✅ `just verify` takes an optional expected API version argument that `just ship` fills from `wrangler deployments status --env <env> --json`, while standalone `just verify <env>` without it falls back to today's plain 200 check and needs no Cloudflare credentials (rejected: querying Wrangler inside `verify`, which would require `CLOUDFLARE_API_TOKEN`).
Decided 2026-12-06 (maintainer, /quest-run triage): ✅ `GET /health`'s `version` becomes `c.env.VERSION.id` from a `version_metadata` binding declared in every `api/wrangler.jsonc` environment because bindings do not inherit, with `"dev"` when empty under `wrangler dev` (rejected: keeping the hard-coded `"0.0.1"` plus a separate field).

- Add `"version_metadata": { "binding": "VERSION" }` at the top level and under both `env.staging` and `env.live` in `api/wrangler.jsonc`, and add `VERSION: WorkerVersionMetadata` to `Cloudflare.Env` in `api/worker-configuration.d.ts`.
- Update `GET /health` in `api/src/health.ts` to return `c.env.VERSION.id || "dev"` as `version`, keeping the existing JSON response shape (`{ status, timestamp, version }`), and add a unit test covering both a populated version ID and an empty local-dev ID.
- In `justfile`:
  - After `(cd api && bun wrangler deploy --env "{{env}}")` in `ship`, read the deployed API Worker version ID from `(cd api && bun wrangler deployments status --env "{{env}}" --json)` (failing loud if no single 100% version ID is returned) and pass it to `just verify "{{env}}" "$api_version"`.
  - Add an optional `api_version=""` parameter to `verify`. When provided, poll `$VITE_API_URL/health` until its JSON `version` matches `$api_version`, reusing `verify`'s 30 s propagation wait (`deadline=$((SECONDS + 30))`, 0.5 s poll) and per-Worker rollback advice (`roll back the API Worker with: (cd api && bun wrangler rollback --env {{env}})`) landed in [#89](https://github.com/moq-dev/hang.live/pull/89), reporting expected vs. observed version on failure. When omitted, keep today's plain `curl -fsS -o /dev/null "$VITE_API_URL/health"` check so standalone `just verify <env>` needs no Cloudflare credentials.
- Exercise against staging to confirm that an old healthy version cannot pass when another version ID is expected, that the just-deployed version passes, and that failure diagnostics name the API Worker.

## Closes

- [#107](https://github.com/moq-dev/hang.live/issues/107)

## Related

- [Finish staging and ship the first release](/quest/m1/deploy-staging-and-release.md) - owns the staging and release deploy pipeline
- [Load the app across a deploy's version skew](/quest/m1/deploy-version-skew.md) - shares the same post-deploy propagation window in `just verify`
