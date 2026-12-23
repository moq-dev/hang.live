# [S] Check Hang against @moq/* public TypeScript declarations

## Goal

`just check` verifies that `app/` type-checks cleanly against
stripped public `.d.ts` declarations emitted from `moq/js/*` (not only raw
workspace source), so accidental reliance on `@internal` or unexported MoQ
symbols fails CI immediately.

## Plan

- Consuming `@moq/*` as raw Bun workspace source lets Hang import or read
  `@internal` fields (such as the decoder's `out.frame`) that npm consumers
  cannot access when built against published declarations.
- Emit `stripInternal: true` declarations for every `@moq/*` package Hang
  consumes and run a TypeScript check in `just check`
  that resolves `@moq/*` to those public `.d.ts` files.
- Keep `just dev` and normal workspace resolution fast and incremental, and
  prove the new check catches an intentional `@internal` reference before
  landing.
