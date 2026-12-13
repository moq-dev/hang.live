# [S] Make the "input controls recover capture and remote decoded media" microphone wait fail fast and load-independent

## Goal

`app/test/media.browser.ts` "input controls recover capture and remote decoded media" fails within seconds, naming the cause, when the host's Chromium `AudioContext` does not advance, and otherwise passes regardless of host load. No agent spends a 15 s timeout, or a pre-push run, discovering a host that can't play audio, and a busy host no longer fails the microphone decode wait.

## Plan

- Evidence from [#178](https://github.com/moq-dev/hang.live/pull/178): on one Mac (Apple M4, macOS 26.6.2), headless Chromium's `AudioContext.currentTime` never advances (rate 0.00) for either the default sink or `sinkId: { type: "none" }`. This is a host audio-output stall, likely its Bluetooth default output, so the test can never pass there whatever the code does. On Linux host `mini` the test passes when idle, but failed once at load average ~10 at the first `decoded("microphone")` wait (`media.browser.ts`, `waitForFunction` timing out at 15 s).
- Precondition: before the microphone cycles, have each page measure its `AudioContext` clock against `performance.now()` over a short window. If it does not advance, fail with an error naming the host audio-output stall and the measured rate, so it never reads as a decode bug.
- Load: find which term of the microphone wait races under load: the viewer's `audio` timestamp passing the publisher's `encoded.microphone + 100`, `audioBytes` growth, or the analyser `rms`. Then make the wait depend on the event rather than wall time. Keep the wait tied to the current capture, as the publisher's `encoded` watermark does today, since a cached audio group from the previous capture can advance the viewer's timestamp, bytes, and RMS after a restart. Reproduce by slowing only the test's browsers (such as pinning them to one core with `taskset` on Linux), never by loading the host. Have a timeout report which term never held, along with the viewer's `AudioContext` state and `currentTime`. If the cause is in `moq-dev/moq`, fix it there. Use no retries, sleeps, or looser assertions.

## Related

- [Fix the failing "room tiles draw each peer through WebGL" browser test](/quest/m0/room-tiles-webgl-browser-test.md) - another `media.browser.ts` failure on agent hosts
