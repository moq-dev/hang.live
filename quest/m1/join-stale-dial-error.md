# [XS] Drop Join's stale dial-error snapshot once MoQ clears it upstream

## Goal

`app/src/join.ts` reads `connection.error` directly once the pinned `moq/` clears `Connection.error` when the URL is cleared. This removes the `Attempt` type, the `stale` snapshot, and the identity comparison added in https://github.com/moq-dev/hang.live/pull/166.

## Plan

- Fold `Attempt` into `State` and expose `state` as one computed: `failed` when the attempt is granted and `connection.error` is set.
- Keep `app/src/join.test.ts`'s Retry-on-same-relay case, which then sets the error only on the stand-in connection while a URL is held.

## Waiting

- moq-dev/moq: https://github.com/moq-dev/moq/issues/11401 (clear `Connection.error` when the URL is cleared) lands and hang.live's `moq/` pin includes it
