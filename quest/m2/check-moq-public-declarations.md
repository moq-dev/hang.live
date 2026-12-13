# [S] Check Hang against @moq/* public TypeScript declarations

## Goal

`just check` verifies that `app/` and `api/` type-check cleanly against
stripped public `.d.ts` declarations emitted from `moq/js/*` (not only raw
workspace source), so accidental reliance on `@internal` or unexported MoQ
symbols fails CI immediately.

## Plan

- Consuming `@moq/*` as raw Bun workspace source lets Hang import or read
  `@internal` fields (such as `decoder.video.out.frame`) that npm consumers
  cannot access when built against published declarations.
- Emit `stripInternal: true` declarations for every `@moq/*` package Hang
  consumes (extending the declaration-boundary pattern `api/package.json`
  already uses for `@moq/auth`) and run a TypeScript check in `just check`
  that resolves `@moq/*` to those public `.d.ts` files.
- Keep `just dev` and normal workspace resolution fast and incremental, and
  prove the new check catches an intentional `@internal` reference before
  landing.

## Required

- [Adopt public VideoFrame APIs from @moq/watch and @moq/publish](/quest/m2/adopt-moq-frame-api.md) - removes Hang's current `@internal` `decoder.video.out.frame` usage so the public-declarations check can pass
