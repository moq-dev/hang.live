# [S] Pin the fix for a reopened camera that delivers no frames

## Goal

Turning the camera off and on always brings the picture back, on Chromium before 160 too. Pin the `moq/` commit that fixes https://github.com/moq-dev/moq/issues/14628 and prove it with repeated on/off cycles.

## Plan

The cause is proven, so do not diagnose it again:

- Chromium before 160 drops a `VideoFrame` without closing it when a camera's track stops, or its reader cancels, while a frame is being delivered ([crbug 586747255](https://crbug.com/586747255)). Once a few pile up, it withholds that camera's frames until garbage collection. The track stays `live` and unmuted.
- `@moq/publish` triggers it by stopping the track with a read outstanding. It drops no frames itself, and `app/src/` is not involved.
- Plain Chromium 156 reproduces it without MoQ, headless and headed. Chrome 160.0.8195.19 does not. The issue holds the reproducer and measurements.

Steps:

1. Pin `moq/` as `CONTRIBUTING.md` describes. Add no retry, timeout, or reload in Hang.
2. On a Chromium before 160, run the issue's burst timing through `Source.Camera` and `Video.Capture`: hold a read, block the page for 70 ms, then turn the camera off from the next task. Unfixed, every third reopen stalls, so 100 cycles without one prove the fix. If the pin brings Chromium 160 or later, use an older build for this, since 160 passes without the fix.
3. Run at least 100 on/off cycles of `app/test/room.html` with two peers. Every reopen must show a picture. If one does not, `roomTest.direct()` tells a silent track from a publisher that dropped its frames. Call it only then, since turning the camera off while it reads can cause the same stall.
4. Run `just ci`, then delete this quest and close the issue below.

If upstream declines a workaround, record that Chromium 160 is the fix on the issue below, check step 3 on a pinned Chromium 160 or later, and close it.

## Waiting

- moq-dev/moq: https://github.com/moq-dev/moq/issues/14628 is closed, by a fix on `main` or by a decision to rely on Chromium 160. Check with `gh issue view 14628 --repo moq-dev/moq`.

## Closes

- https://github.com/moq-dev/hang.live/issues/295
