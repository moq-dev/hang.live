# [S] Adopt public VideoFrame APIs from @moq/watch and @moq/publish

## Goal

Hang's WebGL renderer consumes decoded remote frames and local capture frames
exclusively through supported public `@moq/watch` and `@moq/publish` APIs with
explicit `VideoFrame` ownership, eliminating its reliance on `@internal`
`decoder.video.out.frame` and its custom `#frame()` pump.

## Plan

- Once [moq-dev/moq#11491](https://github.com/moq-dev/moq/issues/11491) lands
  and the `moq/` pin is bumped:
  - Migrate `app/src/room/watch.ts:101` off `@internal` `decoder.video.out.frame`
    onto the supported public frame-consumption API.
  - Migrate `app/src/room/local.ts:116-146` off the custom `#frame()` pump if
    `@moq/publish` ships matching frame ergonomics.
  - Verify frame ownership, zero `VideoFrame` leaks across camera toggles and
    peer joins/leaves, and green WebGL room tests (`just ci`).

## Waiting

- moq-dev/moq: [moq-dev/moq#11491](https://github.com/moq-dev/moq/issues/11491) - provide a public frame-consumption API with explicit `VideoFrame` ownership on `@moq/watch` (and matching ergonomics on `@moq/publish`). Check: `moq-dev/moq#11491` is closed and the bumped `moq/` pin exposes the public API without `@internal`.

## Related

- [Check Hang against @moq/* public TypeScript declarations](/quest/m2/check-moq-public-declarations.md) - turns on the CI check once this removes the last `@internal` dependency
