# [M] Simplify controls and drop bespoke UI micro-components

## Goal

Shrink `app/src/controls.tsx` and surrounding UI chrome by consolidating duplicated device controls, replacing JS mobile layout switching and duplicate audio analysis with CSS and shared state, and deleting `Tooltip`, `Dialog`, `Gradient`, and `isMobile`.

## Plan

Decided 2026-12-24 (maintainer, `/quest-plan`):
- ✅ Drop custom portal `Tooltip` (`app/src/components/tooltip.tsx`, 112 LoC + `biome-ignore`) in favor of native `title` attributes plus compact inline status text for the two forced-open toasts (copy-link feedback in `app/src/layout/app.tsx` and device plug/unplug toast in `app/src/controls.tsx`), and drop the 1 Hz global `setTimeout` `Gradient` (`app/src/components/gradient.tsx`) in favor of a fixed `--link-hue` CSS accent and static CSS gradient (rejected: keeping `Tooltip` and `Gradient`).

Implementation guidance:
- Unify `Microphone` and `Camera` in `app/src/controls.tsx` into one parameterized device toggle + picker component sharing state classification, `CaptureStatus`, `deviceToast`, `selectDevice`, permission button, and outside-click close (with microphone passing its gain slider as a slot/extra).
- Remove `Visualize`'s duplicate `AnalyserNode` and `requestAnimationFrame` loop in `app/src/controls.tsx`; read the existing microphone level from `app/src/room/audio.ts` (or expose it on the local broadcast's audio) so one analyser drives both the tile ring and toolbar meter.
- Replace JS `window.innerWidth < 768` resize listeners (`app/src/util/mobile.ts`) and custom mobile accordion state in `app/src/controls.tsx` and `app/src/layout/app.tsx` with responsive CSS (`md:` classes / flex wrap), keeping touch targets and the narrow-viewport smoke/media selectors intact (`app/test/smoke.ts` and `app/test/media.browser.ts` use ARIA roles/labels — update `app/test/smoke.ts` if the mobile "Open publish menu" wrapper goes away).
- Inline `app/src/components/dialog.tsx` into its two call sites in `app/src/components/create.tsx` and delete `dialog.tsx`, `tooltip.tsx`, `gradient.tsx`, and `util/mobile.ts`.
- Keep `Settings.captions` and the commented-out `ClosedCaptions` stub untouched for [live captions](/quest/m2/live-captions.md).

## Related

- [Delete dead PWA badge, unused font, duplicate randomizers, and boilerplate wrappers](/quest/m2/trim-dead-weight.md)
- [Drop the pre-join preview lobby](/quest/m2/drop-preview-lobby.md)
