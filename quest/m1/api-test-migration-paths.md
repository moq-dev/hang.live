# [XS] Load API test migrations with fileURLToPath

## Goal

API tests load SQL migration files through one shared helper using `fileURLToPath` and `path.join`, fixing Windows paths and Unix paths containing spaces or percent-encoded characters.

## Plan

Decided 2026-12-01 (maintainer, `/quest-import` adversarial triage): ✅ keep in `m1` as a tiny (~10-line) deduplication and path-portability fix (rejected: close).

- Extract a shared migration-loading helper in `api/test/harness.ts` using `fileURLToPath(new URL("../migrations/", import.meta.url))` and `path.join` instead of `.pathname` string concatenation.
- Reuse it in `api/test/harness.ts:51-56`, `api/test/account.test.ts:27-31`, and `api/test/oauth.test.ts:340-344`, removing the three copy-pasted loaders.

## Closes

- [#132](https://github.com/moq-dev/hang.live/issues/132)
