# [M] Invalidate deleted-account sessions and sync sign-out across tabs

## Goal

Deleting an account immediately stops its JWT from minting new relay grants or accessing authenticated API endpoints, and signing out or deleting an account in one tab invalidates open room tabs.

## Plan

Decided 2026-12-01 (maintainer, `/quest-import` adversarial triage): ✅ keep in `m0` as an auth/session reliability fix (rejected: close).

- In `api/src/auth.ts`, verify that the JWT's `account_id` still exists in D1 during `Auth.required` and `Auth.optional`, and when the account is missing fail `Auth.required` with `401` and treat `Auth.optional` as anonymous so deleted accounts' 1-year JWTs cannot mint fresh 2-hour relay grants in `api/src/room.ts:112-133` or hit FK 500s in `api/src/fave.ts:30-35`.
- Align `GET /account/info` missing-account handling (`api/src/account.ts:43-47`) with client token clearing (`app/src/api.ts:44-55`) so a stale token for a deleted account clears `Settings.oauth.token` instead of staying stuck signed in.
- Add a targeted `window.addEventListener("storage", ...)` listener scoped only to removal of `settings.oauth.token` (not inside `persisted()`, which would sync guest credentials and per-tab camera/mic toggles across tabs) that reloads the open room tab only when that tab currently holds a signed-in OAuth session to retire (matching `Settings.logout()` at `app/src/settings.tsx:112-115`), leaving guest rooms uninterrupted during an unrelated sign-out.
- Add API tests verifying deleted-account JWT rejection on `/room/:room/join` and authenticated routes, plus client tests for cross-tab logout propagation.

## Closes

- [#116](https://github.com/moq-dev/hang.live/issues/116)
