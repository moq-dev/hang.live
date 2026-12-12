# [S] Sign out on any dead-session 401 from the API client

## Goal

Every page that calls the API with a session token (Home favorites renewal, favorite buttons, account page), not only room tabs, signs out and reloads as a guest once the API answers that token with `401`, as it does for a deleted account since https://github.com/moq-dev/hang.live/pull/160. Today an open Home tab keeps retrying `/fave/all` with the dead token about once a minute and shows stale favorites until reloaded, and the account page shows "Unauthorized".

## Plan

- In `routes()` (`app/src/api.ts`), give `hc` a `fetch` wrapper: when a request sent with `token` gets `401` and `localStorage` still holds that token, call `Settings.logout()`; if storage holds a newer login, reload instead.
- Delete the per-site handling this subsumes: the `/account/info` `401` branch in `app/src/api.ts` and the signed-in `401` branch in `app/src/sup.tsx`'s `sign`.
- Test that a `401` to a token-bearing request signs out while a `401` to a guest-credential join (`api/src/room.ts`, never sent with a token) does not.

## Waiting

- Maintainer: Should all authenticated `401`s sign out through one API-client `fetch` wrapper, replacing the settled per-call-site plan from https://github.com/moq-dev/hang.live/pull/160?
  - Central fetch wrapper (Recommended) - every caller gets it for free and two special cases are deleted; a stale token found at page load then does a full logout and reload (clearing cached name and avatar) instead of silently dropping the token
  - Per-page handling - add a `401` check to the Home renewal and account page only, keeping today's silent token drop at load
  - Skip - Home and account pages recover on the next reload, and the API already refuses the dead token
