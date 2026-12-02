# [S] Derive room badge and join announcements from participant identities

## Goal

The room participant badge count and TTS join/leave announcements track unique participant identities rather than raw tiles or display-name strings, so screen shares do not inflate counts and renames do not re-announce joins.

## Plan

Decided 2026-12-01 (maintainer, `/quest-import` adversarial triage): ✅ keep in `m1` (rejected: close).

- Derive the active remote participant set by grouping identities directly inside `Room`'s existing `announced.next()` loop (`app/src/room/index.ts:75-102`, which already calls `@moq/room`'s `parse(path)` and opens zero extra watches, avoiding a second `MoqRoom.Room` watch) rather than `room.space.ordered.length - 1` (`app/src/sup.tsx:143-150`).
- Trigger TTS `joined`/`left` announcements (`app/src/room/space.ts:315-335`) per participant identity: arrival arms one join announcement that speaks on the first nonempty display name, cancels if the peer leaves first, and never rearms on subsequent renames (dropping the `name.endsWith("(screen)")` heuristic).
- Add unit tests covering local and remote screen sharing, participant renames, and multi-participant join/leave counts.

## Closes

- [#121](https://github.com/moq-dev/hang.live/issues/121)

## Related

- [List the room's peers for screen readers](/quest/m1/room-peer-list.md) - can reuse the identity-based participant list so screen shares are not duplicated in the roster
