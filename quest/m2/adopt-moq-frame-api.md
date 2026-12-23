# [S] Adopt public VideoFrame APIs from @moq/watch and @moq/publish

## Goal

Hang's WebGL renderer consumes decoded remote frames and local capture frames
exclusively through supported public `@moq/watch` and `@moq/publish` APIs with
explicit `VideoFrame` ownership, eliminating its reliance on `@internal`
`decoder.video.out.frame` and its custom `#frame()` pump.

## Plan

- The `moq/` pin has the public API: `@moq/watch`'s decoder exposes `frames`, a
  `Fanout<VideoFrame>`, and `@moq/publish`'s capture exposes the same type as
  `out.frames` (moq-dev/moq#11884, which its merge queue shows as closed).
- Migrate `app/src/room/watch.ts` off `@internal` `decoder.video.out.frame`.
- Replace the `#frame()` pump in `app/src/room/local.ts` with whatever serves
  both sides, so local and remote tiles read frames the same way.
- Verify frame ownership, zero `VideoFrame` leaks across camera toggles and
  peer joins/leaves, and green WebGL room tests (`just ci`).

## Closes

- [#197](https://github.com/moq-dev/hang.live/issues/197)

## Related

- [Check Hang against @moq/* public TypeScript declarations](/quest/m2/check-moq-public-declarations.md) - turns on the CI check once this removes the last `@internal` dependency
