# [S] Recover from failed favorites requests and preserve in-flight avatar edits

## Goal

Transient API errors on the Home favorites list show a recoverable error state instead of an infinite skeleton or permanently disabled card, and editing an avatar while a profile save is in flight is not clobbered when the save finishes.

## Plan

Decided 2026-12-01 (maintainer, `/quest-import` adversarial triage): ✅ group [#119](https://github.com/moq-dev/hang.live/issues/119) and [#118](https://github.com/moq-dev/hang.live/issues/118) in `m1`, scoping #118 to the 3-line avatar-draft guard and dropping the `/account/info` fetch-owner refactor (rejected: standalone PR for #118; rejected: refactoring `/account/info` fetch ownership).

- In `app/src/home.tsx:36, 67-69, 113-124`, track favorites load errors separately from loading so a failed fetch renders an error message with a Retry action instead of the pulsing skeleton forever.
- In `app/src/home.tsx:72-83, 195-225`, update `handleRemove` so caught errors and non-OK responses propagate to `FavoriteRoom` (by rethrowing or returning a failure result, updating `onRemove`'s type from `void` to a Promise), track an error state in `FavoriteRoom` so removal failures stay visible, and reset `removing(false)` in `finally` so failed removals never leave the card stuck `pointer-events-none`.
- In `app/src/account.tsx:229-264`, snapshot the submitted avatar alongside `submitted = name()` and only call `setAvatar(updatedInfo.avatar)` if the user has not changed the draft avatar while the save was in flight (matching line 252's `name` guard).
- Add unit/component tests for failed favorite load/retry, failed favorite removal recovery, and mid-save avatar edits.

## Closes

- [#119](https://github.com/moq-dev/hang.live/issues/119)
- [#118](https://github.com/moq-dev/hang.live/issues/118)
