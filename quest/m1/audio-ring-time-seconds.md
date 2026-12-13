# [XS] Animate the audio ring ripple in seconds

## Goal

The speaking ring's ripple (`app/src/room/gl/audio.frag`) animates smoothly,
because `app/src/room/gl/audio.ts` passes `u_time` in seconds as the shader
expects, not the `requestAnimationFrame` timestamp in milliseconds.

## Plan

Found by the v0.27-v0.29 re-review (https://github.com/moq-dev/hang.live/pull/185);
cite https://github.com/moq-dev/hang.live/pull/19 under `## Caused by`: it
passed `now` (milliseconds) into a uniform the shader documents as seconds, so
`u_time * rippleSpeed` advances about 25 rad per frame and the ripple flickers
as noise, and float32 precision steps it after hours.

- Pass `now / 1000` in `AudioRenderer.render`; leave `background.frag`, whose
  `WOBBLE_SPEED` is tuned for milliseconds.
- Check it on the running app (`just dev`, speak into a joined room) per
  `REVIEW.md`, which leaves shaders untested.
