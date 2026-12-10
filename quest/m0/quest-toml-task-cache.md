# [S] Adopt quest.toml content-addressed task caching

## Goal

`hang.live` runs `just ci` through `quest.toml` + `quest run` with granular, input-scoped tasks so unchanged `api`, `app`, media, dead-code, and build steps skip in milliseconds on local `.githooks/pre-push` runs and release-branch checks.

Non-goals: eliminating redundant dependency preparation within a single cold `just ci` run (owned by [dedupe-just-ci-deps](/quest/m1/dedupe-just-ci-deps.md)), or changing staging/production deploy flows.

## Plan

`just ci` is the hot loop enforced by `.githooks/pre-push` on every push to `main` (pull requests into `main` already run no CI).

Implementation guidance:

- Add `quest.toml` splitting `just ci` into granular tasks with explicit input globs and `after` edges (for example `quest-check`, `fallow`, `check`, `api-test`, `app-test`, `app-test-media`, and `build`), ensuring lockfiles (`bun.lock`, `flake.lock`), `moq/` submodule state, and `tsconfig`/package files are included in each task's inputs.
- Keep artifact-producing/install steps (`bun install --frozen-lockfile`, generated declarations/assets that a clean checkout expects on disk) either `cache = false` or explicitly verified so a clean worktree never skips required generated outputs.
- Keep `just ci` delegating to `quest run --tier gate` while preserving standalone `just check`, `just build`, and package scripts.
- Verify a second consecutive `just ci` hits the local task cache on every cacheable task, and editing only `api/` skips `app` media tests while still running `api` tests and dependent checks.

## Related

- [Prepare shared dependencies once per just ci run](/quest/m1/dedupe-just-ci-deps.md) - removes duplicate `bun install`, `tsc`, and `moq-libav` invocations on uncached runs
- [Drop redundant pull_request CI on release PRs](/quest/m0/drop-redundant-release-pr-ci.md) - audits release-branch PR workflows
