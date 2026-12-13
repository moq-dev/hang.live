# [S] Fix the macOS "input controls recover capture and remote decoded media" failure

## Goal

`app/test/media.browser.ts` "input controls recover capture and remote decoded media" passes in `just ci` on every macOS host agents push from, so the pre-push hook stops failing on a clean `main`.

## Plan

- Found by [#178](https://github.com/moq-dev/hang.live/pull/178): on an Apple M4 Mac (macOS 26.6.2), a clean checkout of `main` at `e8d52a2` (after the moq 0.22 bump in [#161](https://github.com/moq-dev/hang.live/pull/161)) fails it, as does [#178](https://github.com/moq-dev/hang.live/pull/178)'s head, both times at the first `decoded("microphone")` wait (`media.browser.ts:172`, `waitForFunction` timing out at 15 s), while [#161](https://github.com/moq-dev/hang.live/pull/161) reported it passing on another Mac.
- Make the failing wait report which condition never held (`audio` timestamp, `audioBytes`, or `rms`) and the viewer's audio state, then find the root cause, such as the capture `AudioContext` still running slower than real time on this host. Fix it in `moq-dev/moq` when the cause is there, without retries, sleeps, or looser assertions.

## Related

- [Fix the failing "room tiles draw each peer through WebGL" browser test](/quest/m0/room-tiles-webgl-browser-test.md) - another `media.browser.ts` failure on agent hosts
