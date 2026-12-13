# [XS] Delete the room's dead Leaving effect

## Goal

`app/src/room/index.ts` has no effect that clears the space when
`Local.join` turns false, so no future caller can trigger its leak of every
remote `WatchBroadcast` source.

## Plan

Found by the v0.27-v0.29 re-review (https://github.com/moq-dev/hang.live/pull/185);
cite https://github.com/moq-dev/hang.live/pull/76 under `## Caused by`: its
Leaving effect calls `space.clear()`, which closes tiles but not their
sources and empties the lookup, so the discovery effect's cleanup then finds
nothing to `remove()` and never calls `source.close()`. Today it never runs:
`app/src/sup.tsx` closes the `Room` before clearing `Local.join`.

- Delete the effect; leaving already closes the whole `Room`.
