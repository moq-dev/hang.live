# [XS] Drop redundant pull_request CI on release PRs

## Goal

Avoid running a redundant cold `just check && just build` on `pull_request` into `release` when staging already built, deployed, and smoke-verified the exact tree, keeping only the minimal release-branch guard the maintainer wants.

Non-goals: re-enabling CI on pull requests into `main` (already disabled on `main`: both `.github/workflows/check.yml` and `.github/workflows/release-gate.yml` trigger only on `pull_request: branches: [release]`).

## Plan

Current state verified on `main`:
- Pull requests into `main` run no CI (local `.githooks/pre-push` covers `main`).
- Pull requests into `release` trigger two workflows on `ubuntu-latest`:
  - `.github/workflows/release-gate.yml` (~10s): verifies the merge candidate's Git tree SHA matches a `main` commit whose `staging` deploy succeeded.
  - `.github/workflows/check.yml` (full cold Nix + `just check && just build`): required by `release`'s branch ruleset, duplicating what local pre-push and `deploy.yml` already ran for normal `main` -> `release` promotions, though it still checks direct backports into `release` that bypass staging.

Once the decision below is settled:
- If dropping `check.yml`: remove `.github/workflows/check.yml`, update `release`'s branch ruleset via `kixel-ai/dotfiles`'s `bin/repo-settings` so `Check` is no longer required on `release` (leaving `Release gate` as the sole check, or dropping both if the maintainer chooses), and update `CONTRIBUTING.md`.
- If keeping `check.yml` for backports only (or dropping this quest): close out with no workflow deletion.

## Waiting

- Maintainer: pull requests into `main` already run no CI, while pull requests into `release` run both `release-gate.yml` (tree-matches a green staging deploy) and `check.yml` (full cold Nix `just check && just build`). Should we delete `check.yml` on `release` PRs too?
  - Delete check.yml and keep release-gate.yml (Recommended) - normal `main` to `release` promotions already passed local pre-push plus staging deploy and smoke checks, so `release-gate.yml` proves the exact tree in seconds without a cold Nix build; rare direct backports already bypass `release-gate.yml` and run `just ci` locally
  - Delete both check.yml and release-gate.yml - matches zero-PR-CI everywhere, trading away the automated guard that a `release` PR's tree actually deployed cleanly to staging
  - Keep check.yml on release PRs - keeps a hosted full check for direct backports into `release` at the cost of a cold Nix run on every release promotion

## Related

- [Adopt quest.toml content-addressed task caching](/quest/m0/quest-toml-task-cache.md) - speeds up local and CI checks via task caching
