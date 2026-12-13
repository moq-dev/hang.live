# [XS] Adopt @moq/publish atomic capture retry and device selection

## Goal

`app/src/capture.ts` (`Retry` and `Select` microtask signal choreography) is
deleted and replaced with direct `@moq/publish` capture operations for retrying
failed capture and selecting a device before enabling.

## Plan

- Once [moq-dev/moq#11494](https://github.com/moq-dev/moq/issues/11494) lands
  and the `moq/` pin is bumped:
  - Replace `Retry` and `Select` callers in `app/src/controls.tsx` /
    `app/src/settings.tsx` with `@moq/publish`'s atomic retry and device
    selection methods.
  - Delete `app/src/capture.ts` and update `app/src/capture.test.ts` (or drop
    tests covered upstream while keeping a Hang UI test for retry/device switch).
  - Verify camera and microphone retry and device-switch flows with `just ci`.

## Waiting

- moq-dev/moq: [moq-dev/moq#11494](https://github.com/moq-dev/moq/issues/11494) - expose atomic `retry()` and device selection on `@moq/publish` capture sources. Check: `moq-dev/moq#11494` is closed and the bumped `moq/` pin exports atomic retry and device selection.
