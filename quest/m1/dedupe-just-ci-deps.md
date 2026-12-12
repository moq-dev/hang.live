# [S] Prepare shared dependencies once per just ci run

## Goal

`just ci` runs `bun install`, `moq/js/libav` build, and `api` declaration builds once per invocation instead of repeating them across check, media test, and build steps, while keeping standalone package scripts self-contained.

## Plan

Decided 2026-12-01 (maintainer, `/quest-import` adversarial triage): ✅ keep in `m1` because `just ci` is the hot loop on every `.githooks/pre-push` and merge-queue candidate (rejected: close).

- Eliminate the verified duplication in `justfile:22, 31, 47`, `api/package.json:16, 18, 21`, and `app/package.json:8-14`:
  - `bun install --frozen-lockfile` currently runs 2x (`check` and `build`).
  - `api` declaration build (5x `tsc` in `moq/js/{clock,signals,qmux,net,auth}` + 1x `tsc` in `api`) currently runs 4x (24 `tsc` spawns).
  - `moq/js/libav` build (`rmSync` + `nix build ../..#moq-libav`) currently runs 2x (`app test:media` and `app build`).
- Have `just ci` prepare shared dependencies once and invoke the underlying check, test, and build steps directly, while keeping standalone `just check`, `just build`, and package scripts working when invoked individually.
- Measure `just ci` runtime before and after and record both in the PR.

## Closes

- [#109](https://github.com/moq-dev/hang.live/issues/109)
