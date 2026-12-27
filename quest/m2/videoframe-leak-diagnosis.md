# [XS] Pin the @moq/watch fix for a picture kept after a camera turns off

## Goal

A peer's tile returns to its avatar, with no `VideoFrame` left open, every time that peer turns its camera off.

## Plan

`@moq/watch`'s `Decoder` can clone one last picture into `out.frame` after clearing it, because the
deselected rendition closes a few microtasks later. The tile then stays frozen until the camera returns.
https://github.com/moq-dev/moq/issues/14448 has the captured stack, a unit reproducer, and a tested fix.

1. Bump `moq/` past the fix, as `CONTRIBUTING.md`'s "MoQ updates" describes.
2. Run `just ci`.
3. On Windows, run the reproduction script from https://github.com/moq-dev/hang.live/issues/272 for 150 s. At
   `0a97e993` it got stuck in 5 of 116 camera on/off cycles, and in none of 170 with the fix.
4. If a frame still leaks, `app/test/media.browser.ts` prints the stacks that created and read it. Follow those.

## Hosts

- windows - about 1,000 cycles on Linux never showed it

## Waiting

- moq-dev/moq: https://github.com/moq-dev/moq/issues/14448 is closed by a fix on `main`

## Closes

- [#272](https://github.com/moq-dev/hang.live/issues/272)
