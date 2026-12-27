# [XS] Drop dead captions settings and commented-out control

## Goal

Remove the unused local-caption leftovers from closed PR
[#65](https://github.com/moq-dev/hang.live/pull/65) (`Settings.captions.render`,
`Settings.captions.capture`, `supportsWebGPU()`, and the commented-out
`ClosedCaptions` button) and clear those stale `localStorage` keys for past
visitors immediately rather than waiting on hosted `moq.pro` transcription.

## Plan

Decided 2026-12-27 (delegated by maintainer, `/quest-plan` following first-principles audit):

- ✅ Delete dead `Settings.captions.*` and commented-out `ClosedCaptions` now
  and add `"settings.captions.render"` and `"settings.captions.capture"` to the
  existing `storage.removeItem` cleanup block in `app/src/settings.tsx`
  (rejected: leaving dead signals and `supportsWebGPU()` in `settings.tsx`
  until `/quest/m2/live-captions.md` unblocks).

Implementation guidance:

- In `app/src/settings.tsx`:
  - Remove `Settings.captions` (`render` and `capture`) and `supportsWebGPU()`.
  - Add `"settings.captions.render"` and `"settings.captions.capture"` to the
    stale-key `storage.removeItem` cleanup so past visitors do not retain
    `settings.captions.render = "true"`.
- In `app/src/controls.tsx`: delete the commented-out `ClosedCaptions` function.
- Verify with `just check` (including `fallow` and `settings.test.ts`).

## Related

- [Live captions from moq.pro transcripts](/quest/m2/live-captions.md) - will add a new off-by-default caption storage key once hosted transcription is live
