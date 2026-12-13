# [XS] Retry notification sounds whose first load failed

## Goal

A chat or select chime whose first fetch or decode fails plays again once the
network recovers, instead of staying silent for the session and logging an
unhandled rejection on every later message.

## Plan

Found by the v0.27-v0.29 re-review (https://github.com/moq-dev/hang.live/pull/185);
cite https://github.com/moq-dev/hang.live/pull/46 under `## Caused by`: its
`Sound.notificationNode` (`app/src/room/sound.ts`) caches the `Promise.all` of
the loads even when it rejects, and `load` decodes a non-OK response.

- Throw on a non-OK response in `load`, evict the cache entry when the load
  rejects, and catch the rejection where `notification` is fired with `void`
  (`app/src/room/broadcast.ts`, `app/src/room/index.ts`).
- Unit-test that a failed load is retried on the next notification.
