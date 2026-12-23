# [XS] Adopt @moq/publish atomic capture retry and device selection

## Goal

`app/src/capture.ts` (`Retry` and `Select` microtask signal choreography) is
deleted and replaced with direct `@moq/publish` capture operations for retrying
failed capture and selecting a device before enabling.

## Plan

- [moq-dev/moq#11494](https://github.com/moq-dev/moq/issues/11494) is in the
  `moq/` pin: `Camera` and `Microphone` have `retry()`, and setting a device's
  `preferred` updates `requested` synchronously.
  - Replace `Retry` and `Select` callers in `app/src/controls.tsx` /
    `app/src/settings.tsx` with `@moq/publish`'s atomic retry and device
    selection methods.
  - Delete `app/src/capture.ts` and update `app/src/capture.test.ts` (or drop
    tests covered upstream while keeping a Hang UI test for retry/device switch).
  - Verify camera and microphone retry and device-switch flows with `just ci`.
