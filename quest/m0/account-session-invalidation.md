# [M] Invalidate deleted-account sessions and sync sign-out across tabs

## Goal

Deleting an account immediately stops its JWT from minting new relay grants or accessing authenticated API endpoints, and signing out or deleting an account in one tab invalidates open room tabs.

## Plan

Decided 2026-12-01 (maintainer, `/quest-import` adversarial triage): ✅ keep in `m0` as an auth/session reliability fix (rejected: close).

- In `api/src/auth.ts`, verify that the JWT's `account_id` still exists in D1 whenever a Bearer token is presented on `Auth.required` or `Auth.optional`, returning `401` when the account is missing (requests with no token on `Auth.optional` still proceed as anonymous guests). This stops deleted accounts' 1-year JWTs from minting fresh 2-hour relay grants in `api/src/room.ts:112-133` or hitting FK 500s in `api/src/fave.ts:30-35`, and triggers the client's existing `401` token-clearing path (`app/src/api.ts:44-55`).
- In the room join loop (`app/src/sup.tsx:58-68`), handle a `401` on a signed-in join or renewal like the guest case: clear `Settings.oauth.token` if it still holds the rejected token, and retire the old relay session (the reload on identity change) so the room reconnects as a guest. An already-open room otherwise never learns of a deletion done in another browser, since no `storage` event fires and `/account/info` was already fetched.
- Align `GET /account/info` missing-account handling (`api/src/account.ts:43-47`) with client token clearing (`app/src/api.ts:44-55`) so a stale token for a deleted account clears `Settings.oauth.token` instead of staying stuck signed in.
- Add a targeted `window.addEventListener("storage", ...)` listener scoped only to removal of `settings.oauth.token` (not inside `persisted()`, which would sync guest credentials and per-tab camera/mic toggles across tabs) that reloads the open room tab only when that tab currently holds a signed-in OAuth session to retire (matching `Settings.logout()` at `app/src/settings.tsx:112-115`), leaving guest rooms uninterrupted during an unrelated sign-out.
- Add API tests verifying deleted-account JWT rejection on `/room/:room/join` and authenticated routes, plus client tests for cross-tab logout propagation.

## Closes

- [#116](https://github.com/moq-dev/hang.live/issues/116)
