# [XS] Enforce one routable room-name rule in form and API

## Goal

The room create form and the API share a single room-name validator that enforces length bounds and rejects dot segments (`.` and `..`), preventing client/API mismatches and relay path normalization bugs.

## Plan

Decided 2026-12-01 (maintainer, `/quest-import` adversarial triage): ✅ keep in `m0` as a tiny security/validation fix (rejected: close).

- Tighten `isValidRoom` in `api/src/client.ts:67-74` to enforce `1..100` characters and reject `.` and `..` (in addition to `/^[a-zA-Z0-9._-]+$/`).
- Reuse that single rule in `api/src/room.ts:9` (`nameSchema`) and `app/src/components/create.tsx:28-46` so `%2e%2e` cannot pass server validation into `${RELAY_PREFIX}/${room}` relay grant construction (`api/src/room.ts:84-96, 104-134`) and >100-char names are rejected in the form.
- Add unit tests covering `.`, `..`, `%2e%2e`, empty, and >100-char room names in both `isValidRoom` and `POST /room/:room/join`.

## Closes

- [#129](https://github.com/moq-dev/hang.live/issues/129)
