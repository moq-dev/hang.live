# [XS] Await the relay renewal test's rejection assertion

## Goal

`app/src/relay.test.ts`'s "the first sign failing throws at once" fails when
`renew` stops throwing on the first failed sign.

## Plan

Found by the v0.27-v0.29 re-review (https://github.com/moq-dev/hang.live/pull/185);
cite https://github.com/moq-dev/hang.live/pull/53 under `## Caused by`: its
test calls `expect(...).rejects.toThrow(...)` without `await`, so the test
ends before the assertion settles.

- `await` the assertion, as `api/test/room.test.ts` does, and see it fail
  against a `renew` that swallows the first error.
- Search `app/` and `api/` tests for other unawaited `.rejects`/`.resolves`
  and fix them the same way.
