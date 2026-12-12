# [XS] Audit and settle pull_request CI on release PRs

## Goal

Settle the scope of `pull_request` CI on `release` PRs so `release` keeps only the hosted guards the maintainer actually wants (balancing the cost of a cold `ubuntu-latest` Nix `just check && just build` against full-suite validation of combined release trees and backports).

Non-goals: re-enabling CI on pull requests into `main` (already disabled on `main`: both `.github/workflows/check.yml` and `.github/workflows/release-gate.yml` trigger only on `pull_request: branches: [release]`).

## Plan

Current state verified on `main`:
- Pull requests into `main` run no CI (local `.githooks/pre-push` covers `main`, though pushes using `--no-verify` or multi-PR merges into `main` can produce a combined tree that never ran `just ci` locally).
- `deploy.yml` on `main` runs `bun install`, `just package staging`, and `just ship staging` (migrations, Worker deploy, `/health` + asset check, and `just smoke`), NOT `just check` (`fallow`, `bun run check`, unit tests, or media tests).
- Pull requests into `release` trigger two workflows on `ubuntu-latest`:
  - `.github/workflows/release-gate.yml` (~10s): verifies the merge candidate's Git tree SHA matches a `main` commit whose `staging` deploy succeeded.
  - `.github/workflows/check.yml` (full cold Nix + `just check && just build`): required by `release`'s branch ruleset. This is the only GitHub workflow that runs the full test and lint suite before production, covering both combined `main` merge trees on normal release promotions and direct backports into `release` (which fail `Release gate` and rely on `Check` passing before an admin merges past the gate with `gh pr merge --merge --admin` per `CONTRIBUTING.md:55-57`).

Once the decision below is settled:
- If dropping `check.yml`: remove `.github/workflows/check.yml`, update `release`'s branch ruleset via `kixel-ai/dotfiles`'s `bin/repo-settings` so `Check` is no longer required on `release` (leaving `Release gate` as the sole check, or dropping both if the maintainer chooses), update `CONTRIBUTING.md` (including the backport section to require running `just ci` locally on the exact backport merge candidate before an admin bypasses `Release gate`), and update stale `Check` references in `.github/workflows/release-gate.yml` and `justfile`.
- If keeping `check.yml` (for all release PRs or for backports / non-staging-verified trees): keep or scope the workflow accordingly, or close this quest with no workflow deletion.

## Waiting

- Maintainer: `.github/workflows/check.yml` on `release` PRs is the only GitHub workflow that runs the full `just check && just build` test and lint suite before production (`deploy.yml` only packages, deploys, and runs `just smoke`). Dropping it saves a cold `ubuntu-latest` Nix run on every `release` PR, at the cost of losing hosted full-suite coverage on combined `main` release candidates and on admin-merged backports (which currently wait for `Check` before bypassing `Release gate`). How should we handle `check.yml` on `release` PRs?
  - Keep check.yml on release PRs (Recommended) - preserves the only hosted full test and lint run on combined `main` release trees and admin-merged backports (which only runs on `release` PRs, never on `main` PRs)
  - Delete check.yml and keep release-gate.yml - removes the cold Nix run on `release` PRs, relying on local pre-push plus staging package/smoke for normal promotions and requiring local `just ci` on the exact backport candidate before an admin bypasses `Release gate`
  - Delete both check.yml and release-gate.yml - matches zero-PR-CI everywhere, trading away both hosted full-suite verification and the automated guard that a `release` PR's tree deployed cleanly to staging

## Related

- [Adopt quest.toml content-addressed task caching](/quest/m0/quest-toml-task-cache.md) - speeds up local `just ci` checks via task caching
