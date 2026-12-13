# [XS] Disconnect microphone analysers from their source on cleanup

## Goal

Closing the publish menu's level meter or a tile's audio pipeline detaches its
`AnalyserNode` from the microphone graph, so remounts stop accumulating
analysers that keep processing until the mic session ends.

## Plan

Found by the v0.27-v0.29 re-review (https://github.com/moq-dev/hang.live/pull/185).
No single PR caused it: the pattern came from direct commits to `main` in
June 2025 (`0c8821e`, `2ac736d`, `117fea1`), before Hang used PRs, so the
fixing PR says so under `## Caused by`.

- `AudioNode.disconnect()` with no arguments drops only the analyser's own
  outgoing edges; the source's edge into it stays. Call
  `node.disconnect(analyzer)` in `app/src/controls.tsx` (`Visualize`) and
  `root.disconnect(analyser)` in `app/src/room/audio.ts`, as
  `app/test/media.tsx` already does.
- Capture teardown may already have disconnected the root's outputs when the
  mic is turned off or switched, and a targeted `disconnect` of a missing edge
  throws `InvalidAccessError`. Treat that `DOMException` (by `name`) as
  already detached and rethrow anything else, so the effect still resubscribes
  to the new root.
