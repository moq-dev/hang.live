# [S] Adopt quest.toml content-addressed task caching

## Goal

`hang.live` runs `just ci` through `quest.toml` and Quest's cached task runner with granular, input-scoped tasks so unchanged `api`, `app`, media, dead-code, and build steps skip in milliseconds on local `just ci` / `.githooks/pre-push` runs (and any future persistent merge-queue runner).

Non-goals: speeding up cold ephemeral `ubuntu-latest` release-branch runs (which have no persisted cache), eliminating redundant dependency preparation within a single uncached `just ci` run (owned by [dedupe-just-ci-deps](/quest/m1/dedupe-just-ci-deps.md)), or changing staging/production deploy flows.

## Plan

`just ci` is the hot loop enforced by `.githooks/pre-push` on every push to `main` (pull requests into `main` already run no CI).

Implementation guidance:

- Add `quest.toml` splitting `just ci` into granular tasks with explicit input globs and `after` edges (for example `quest-check`, `fallow`, `check`, `api-test`, `app-test`, `app-test-media`, and `build`), ensuring lockfiles (`bun.lock`, `flake.lock`), `moq/` submodule state, `tsconfig`/package files, and cross-package inputs (including shared `@hang/api/client` / `api/src/**` inputs that `app` and `test:media` depend on) are included in each task's inputs.
- Keep artifact-producing/install steps (`bun install --frozen-lockfile`, generated declarations/assets that a clean checkout expects on disk) either `cache = false` or explicitly verified so a clean worktree never skips required generated outputs.
- Update `just ci` to invoke Quest's cached task runner over the full gate tier (matching the pinned CLI, for example `quest test --tier gate --all` so a clean checkout does not skip tasks by diff) while preserving standalone `just check`, `just build`, and package scripts.
- Verify a second consecutive `just ci` hits the local task cache on every cacheable task, and editing only `api/test/` skips `app` media tests while still running `api` tests and dependent checks (whereas editing shared `api/src/` client code invalidates `app` and `test:media`).

## Related

- [Prepare shared dependencies once per just ci run](/quest/m1/dedupe-just-ci-deps.md) - removes duplicate `bun install`, `tsc`, and `moq-libav` invocations on uncached runs
- [Audit and settle pull_request CI on release PRs](/quest/m0/drop-redundant-release-pr-ci.md) - audits release-branch PR workflows
