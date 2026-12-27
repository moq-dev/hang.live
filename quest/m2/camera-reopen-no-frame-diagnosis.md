# [S] Diagnose and resolve camera reopen sending no frames

## Goal

Instrument `app/test/room.tsx` to expose camera track, capture, and encoder state, test whether the intermittent camera-reopen no-frame failure still reproduces against current `moq/` (`4dc0e49b8c`), prove whether the `MediaStreamTrack` emits no frames or `@moq/publish` drops or stalls them, and resolve `#295` based on the proven outcome (fix in Hang, file upstream in `moq-dev/moq` and track the pin bump, or close `#295` with evidence).

## Plan

Context (verified on `origin/main` at `0349ae47`, with `moq/` pinned at `4dc0e49b8c`):
- `app/src/room/local.ts` delegates camera acquisition, framing, and encoding to `@moq/room` (`RoomLocal`) and `@moq/publish`, binding the local tile's `frame` to `Publish.latestFrame(this.#signals, this.core.camera.capture.out.frames)` and `display` to `this.core.camera.capture.out.display`. `app/src/room/video.ts` (`Video.#runFrame`) keeps `frameActive = false` (rendering the avatar) while `video.frame` is `undefined`.
- In `moq/`, `Publish.Source.Camera` (`moq/js/publish/src/source/camera.ts`) retries failed `getUserMedia` opens and ended tracks, but not a live track that delivers no frames; `Publish.Video.Capture` (`moq/js/publish/src/video/capture.ts`) pulls the initial frame through `TrackProcessor` (`moq/js/publish/src/video/processor.ts`, which uses `MediaStreamTrackProcessor` on Chromium), sets `out.display` only once that first frame arrives, and repeats its held frame every ~250 ms when quiet; `Publish.Video.Encoder` (`moq/js/publish/src/video/encoder.ts`, `#runDimensions` / `#runCatalog`) waits for `capture.out.display` and a fatal-free encoder before setting `#live`, otherwise advertising `{ ...last, enabled: false }`.
- `app/test/room.tsx` (`roomTest.state().local`) currently exposes only `showing` and `device`, so a stuck reopen cannot distinguish a silent `MediaStreamTrack`, a backoff `prompting` state, an encoder error, or a stalled `@moq/publish` pipeline.

Steps:
1. **Instrument `app/test/room.tsx` to separate capture, publication, and encoding**:
   - Extend `roomTest.state().local` with:
     - `local.webcam.out.state` (kind and error, if any) and `local.core.camera.error` (encoder/fatal error while the device is live),
     - the active `MediaStreamTrack`'s `readyState`, `muted`, and `getSettings()`,
     - `local.core.camera.capture.out.display`,
     - the outgoing camera catalog's video rendition `enabled` flags, and
     - frame counters and first-frame timestamps from both `@moq/publish`'s capture output and a parallel direct `MediaStreamTrackProcessor` reading the **original** `MediaStreamTrack` (never an unstopped clone, which would hold the capture device open across toggles). Cancel the probe reader as soon as the camera source changes or turns off, and close every `VideoFrame` it reads so `drained()` stays clean. Note that `Capture` repeats its held frame every ~250 ms while quiet, so only the direct-read counter reflects camera delivery while capture-output counts include repeats.
   - Surface this diagnostic snapshot when `shows()` fails in `app/test/media.browser.ts`, preserving existing camera-switch and `drained()` assertions.
2. **Reproduce on current `moq/` (`4dc0e49b8c`)**:
   - Run at least 100 camera on/off cycles (matching the toggle loop in `app/test/media.browser.ts`) on Linux headless Chromium with `FAKE_MEDIA` devices to test whether the failure still reproduces at `4dc0e49b8c`.
   - Do not load host CPU with stress tools (`stress`, `stress-ng`) when reproducing — other agents share the host; slow only the process under test (for example, pinning it with `taskset`) if needed.
   - If it reproduces, capture the telemetry snapshot correlating direct track frame delivery with `capture.out.display`, `local.core.camera.error`, `local.showing`, outgoing catalog `enabled`, and peer decoded frames; if the track itself delivers zero frames, compare against headed Chromium or a real camera.
3. **Act on the proven outcome (no speculative retries or timeouts)**:
   - **Not reproduced (100+ cycles pass with zero stuck reopens at `4dc0e49b8c`)**: keep the `app/test/room.tsx` diagnostics, record the cycle count and pin on `#295`, verify `just ci`, and close `#295` as no longer reproducing.
   - **Hang bug (`app/src/`)**: fix the root cause in Hang, keep the `app/test/room.tsx` diagnostics, verify `just ci` and repeated toggle cycles pass, and close `#295` in that PR.
   - **Upstream `@moq/publish` stall, drop, or encoder error (track emits frames, publish/encode pipeline stalls or fails), or a silent track that also reproduces on headed Chromium / a real camera**: keep Hang's test diagnostics in the PR, file a minimal reproducer issue in `moq-dev/moq` with the captured telemetry (per `AGENTS.md`, reusable media/capture fixes belong upstream), and rewrite this quest into a `Waiting` pin-bump quest (`moq-dev/moq: ...`) that retains `## Closes` for `#295` until the upstream fix is pinned and verified against `just ci` and repeated cycles.
   - **Headless Chromium fake-device quirk only (track delivers zero frames on reopen with `FAKE_MEDIA`, and headed/real-device cycles do not reproduce)**: document the captured track telemetry (`readyState`, `muted`, settings, direct-read count) on `#295`, do not add retries or timeouts in production code to mask a missing capture signal, close `#295` with the evidence, and either avoid the fake-device quirk in `app/test/media.browser.ts` or file a separate test-flake issue if the `cameras()` loop still hits it.

## Closes

- https://github.com/moq-dev/hang.live/issues/295
