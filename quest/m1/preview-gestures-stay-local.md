# [XS] Keep the pre-join preview's gestures local

## Goal

Zooming or dragging your own tile in the pre-join preview
(`app/src/components/profile.tsx`) no longer changes where it opens in the
room, and a swipe that starts on the preview canvas but on no tile still
scrolls the page on touch devices.

## Plan

Found by the v0.27-v0.29 re-review (https://github.com/moq-dev/hang.live/pull/185).
No single PR caused it: publishing gestures from the profile `Space` and the
unconditional `preventDefault` on `touchstart` came from 2025 direct commits
to `main` (`4da5c25`, `69f7eaa`) that
https://github.com/moq-dev/hang.live/pull/63 carried into
`app/src/room/gesture.ts` and `app/src/room/space.ts`, so the fixing PR says
so under `## Caused by`.

- `Gesture.#publish` writes the camera source's
  `location.window.position`, which the room's tile reads on join, while
  `LocalPreview` resets only the preview tile after 2 s. Skip publishing when
  the `Space` is in profile mode.
- `Space` cancels a touch event only while `Gesture` holds a tile: have
  `touchStart`, `touchMove`, and `touchEnd` report that, with `touchMove`
  returning `false` when nothing is held, replacing the unconditional
  `preventDefault` calls in `Space`.
- Unit-test the held-tile results and the profile-mode publish skip in
  `app/src/room/gesture.test.ts`.
