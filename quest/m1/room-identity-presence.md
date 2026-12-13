# [S] Derive room badge count from participant identities

## Goal

The room participant badge count tracks unique participant identities rather
than raw tiles, so screen shares do not inflate counts.

## Plan

Decided 2026-12-01 (maintainer, `/quest-import` adversarial triage): ✅ keep in `m1` (rejected: close).
Decided 2026-12-12 (maintainer, `/quest-plan`): ✅ drop TTS join/leave announcements from scope because all TTS is being deleted in [delete-memes-tts-and-markdown-chat](/quest/m1/delete-memes-tts-and-markdown-chat.md) (rejected: keep `speechSynthesis` announcements).

- Derive the active remote participant set by grouping identities directly inside `Room`'s existing `announced.next()` loop (`app/src/room/index.ts:75-102`, which already calls `@moq/room`'s `parse(path)` and opens zero extra watches, avoiding a second `MoqRoom.Room` watch) rather than `room.space.ordered.length - 1` (`app/src/sup.tsx:143-150`).
- Add unit tests covering local and remote screen sharing and multi-participant join/leave counts.

## Closes

- [#121](https://github.com/moq-dev/hang.live/issues/121)

## Related

- [List the room's peers for screen readers](/quest/m1/room-peer-list.md) - can reuse the identity-based participant list so screen shares are not duplicated in the roster
- [Delete memes, TTS, onboarding tutorial, and markdown chat](/quest/m1/delete-memes-tts-and-markdown-chat.md) - removes TTS join/leave announcements
