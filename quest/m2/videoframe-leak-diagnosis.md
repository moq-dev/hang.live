# [S] Diagnose and resolve intermittent VideoFrame leak on camera toggle

## Goal

Capture per-frame creation stacks in `app/test/room.tsx` so any leaked `VideoFrame` names its allocator on `drained()` failure, reproduce the intermittent `open: 1` leak after cameras turn off, and either fix the ownership race in Hang or file a minimal reproducer issue in `moq-dev/moq` and track the `moq/` pin bump once fixed upstream.

## Plan

Context (verified on `origin/main` at `c286549`, where PR `#285` has already bumped `moq/` to `0a97e993`):
- `app/src/` never constructs, clones, or closes a `VideoFrame`; all frames are allocated and owned inside `@moq/publish`, `@moq/watch`, or `@moq/video`.

Steps:
1. **Capture per-frame creation stacks (`app/test/room.tsx`, `app/test/media.browser.ts`)**:
   - Instrument `own()` in `app/test/room.tsx:22-27` with a `Map<VideoFrame, string>` (replacing or augmenting `open: Set<VideoFrame>`) that records an allocation stack trace when a `VideoFrame` is first seen (preserving the first stack — or appending later stacks — so `ReadableStreamDefaultReader.prototype.read` at `app/test/room.tsx:45-50` does not overwrite the constructor/clone creation stack), and removes it in `VideoFrame.prototype.close` (`app/test/room.tsx:28-32`).
   - Return surviving frames' stacks from `harness.state()` (`app/test/room.tsx:121-147`) and include them in the `drained()` failure output in `app/test/media.browser.ts:501-506` so every leak failure self-identifies its owner.
2. **Reproduce and identify the allocator**:
   - Run repeated camera on/off cycles in `app/test/media.browser.ts:520-524` (without CPU stress tools, per host rules) to capture the stack of the leaked `open: 1` frame.
   - Verify the captured stack against the primary static suspects:
     1. Cancel-vs-pull races where a `VideoFrame` is in flight between `pull` and `read` when cancellation occurs across `Distributor.subscribe` (`moq/js/video/src/fanout.ts:78-124`), `Frames.subscribe` (`moq/js/publish/src/video/capture.ts:276-346`), and `rewrite` (`moq/js/publish/src/video/processor.ts:106-124`), especially when `WatchBroadcast` forces a re-subscribe (`app/src/room/watch.ts:110-115`) or `holdLatest` cancels its reader (`moq/js/video/src/latest.ts:28-56`).
     2. Async race between `Frames.close()` (`moq/js/publish/src/video/capture.ts:348-355`) and `demand.pull()` / `deliver()` (`moq/js/publish/src/video/capture.ts:190-264`).
     3. Note that `moq-dev/moq#14305` (included in `0a97e993`) only planned worker-capture and `<video>`-fallback teardown leaks, not Chromium's direct `MediaStreamTrackProcessor` path (`moq/js/publish/src/video/processor.ts:15-19`).
3. **Fix in Hang or file upstream and track the pin bump**:
   - If the leak is triggered by Hang's `WatchBroadcast` frame-signal handling (`app/src/room/watch.ts:110-115`) or other `app/src/` teardown, fix it in Hang, keep the stack-trace diagnostics, verify both `just ci` and that the repeated-cycle reproduction from step 2 fails before the fix and passes after it, and close `#272` in that PR.
   - If the leak lives in `@moq/*`, keep Hang's stack-trace test diagnostics in the PR, file a minimal reproducer issue in `moq-dev/moq` with the captured stack (per `AGENTS.md`, reusable media/protocol fixes belong upstream), and rewrite this quest into a `Waiting` pin-bump quest (`moq-dev/moq: ...`) that keeps `## Closes` for `#272` so `#272` only closes once the upstream fix is pinned and verified against both `just ci` and the repeated-cycle reproduction.

## Closes

- [#272](https://github.com/moq-dev/hang.live/issues/272)
