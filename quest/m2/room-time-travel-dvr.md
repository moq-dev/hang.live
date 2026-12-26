# [M] Instant -30s room time-travel (live-to-DVR scrub)

## Goal

Let any visitor in a Hang room scrub back up to 30 seconds mid-call straight from the relay's live cache, pause, and snap back to live—rewinding every remote tile's video, spatial audio, and captions in lockstep without cross-machine clock skew and without interrupting live peers.

Non-goals: variable playback speed (`1.5x` catch-up waits for upstream `moq` `0.23` `watch-playback-speed.md`), cross-broadcast shared `Timeline` drift-locking (upstream `moq` `0.23` `watch-sync-broadcasts.md`), hosted archive storage past the 30-second relay cache, rewinding the visitor's own local camera preview, or persisting DVR state across reloads.

## Plan

Decided 2026-12-26 (maintainer, `/quest-plan`):
- ✅ Drive room-wide DVR from one `Room`-level playhead state (`live` vs `{ mode: "dvr", lag, paused }`) synced across every remote `WatchBroadcast` via public `Watch.Player` `mode`, `paused`, and media-time `seek(Duration)` rather than cross-machine wall-clock subtraction, per-tile-only scrubbers, or a bespoke local frame buffer (rejected: seeking by `Clock.wall()` against each peer's uncalibrated system clock `sync.clock`, which drifts whenever a peer's clock is skewed; per-tile-only scrubbers; buffering decoded frames in Hang instead of reading the relay's 30 s cache via `@moq/watch`).
- ✅ Keep the visitor's desired mic state in `Settings.microphone.enabled` (`wanted`) and derive `RoomLocal`'s capture switch from `wanted && dvr.mode === "live"`, with a visible `"Replaying -15s · Mic paused"` indicator while `wanted` is on, so clicking mute during replay edits only `wanted` and can never open capture while listening to the past (rejected: mutating `local.core.microphone.enabled` directly while the mic button still toggles that same signal; leaving the local mic hot during rewind).
- ✅ Use `1x` replay, Pause/Resume (clamping lag back into the 30-second cache window and re-seeking all tiles on resume), `-15s` / `-30s` jumps, and a `LIVE` snap pill inside a compact expandable bottom control rather than hacking client-side audio playback rate before upstream `0.23` speed support lands (rejected: custom `AudioBufferSourceNode.playbackRate` time-stretching; a permanently expanded full-width timeline bar over the spatial canvas).

Implementation guidance:
- **DVR hooks on `WatchBroadcast` (`app/src/room/watch.ts`)**:
  - Pass reactive `mode: Signal<Watch.Mode>` (default `"live"`) and `paused: Signal<boolean>` (default `false`) inputs into `Watch.Player`, and expose `seek(target: Clock.Duration)` plus read-only `syncNow()` (`#player.sync.now()`) and `syncTimestamp()` (`#player.sync.out.timestamp`).
  - Rewind already-playing tiles strictly on their own media clock (`syncNow()` or `syncTimestamp()` minus `delta`), avoiding cross-machine wall-clock skew completely and working identically for unclocked external OBS/CLI broadcasts.
- **Room-level time-travel controller (`app/src/room/index.ts`, `app/src/room/dvr.ts`)**:
  - Maintain a `Room`-owned `Dvr` controller holding `mode` (`"live" | "dvr"`), `paused`, and the active lag relative to live (measured via `@moq/clock` `Clock.now()`, clamped to `[0, MAX_LAG]` where `MAX_LAG = 30s`).
  - `rewind(delta: Clock.Duration)`:
    - Computes the new clamped `lag` (`min(MAX_LAG, currentLag + delta)`), sets `mode` to `"dvr"` and `paused` to `false`, and for each remote `WatchBroadcast` already participating in the replay computes its base media time from `watch.syncNow() ?? watch.syncTimestamp()`—falling back to its remembered `{ target, at }` from an in-flight seek (`target + (paused ? 0 : Clock.now().since(at))`) so rapid back-to-back `-15s` clicks never see `undefined`—and seeks to `base.saturatingSub(appliedDelta)`, updating `{ target, at: Clock.now() }`.
    - Hold any remote tile that arrives *after* entering DVR muted and hidden (`mode` stays `"live"` with audio muted and video `visible: "never"`, or deferred before starting playback) until the visitor returns to `LIVE`, so newly joined peers or fresh screen shares never talk at the live edge over the replay or open out of step at the oldest cached group.
  - `pause()` / `resume()`:
    - While paused, `lag` grows with elapsed `@moq/clock` monotonic time. On `resume()`, clamp `lag` to `MAX_LAG` (`30s`): if pausing outlasted the 30-second relay cache, re-seek every tile participating in the replay to its retained edge minus `MAX_LAG` before clearing `paused` so all tiles resume in lockstep and the lag readout stays accurate.
  - `live()`: sets `paused` to `false`, flips `mode` back to `"live"`, and resets `lag` to `0`.
- **Decoupled mic pause during replay (`app/src/room/local.ts`, `app/src/controls.tsx`, `app/src/sup.tsx`)**:
  - Keep `Settings.microphone.enabled` as the visitor's desired mic state (`wanted`) and give `Local` a separate internal capture signal passed to `RoomLocal` (`microphone: { enabled: micCapture }`), derived reactively as `Settings.microphone.enabled && !micSuppressed` (where `Room` sets `micSuppressed` whenever `dvr.mode === "dvr"`).
  - Have `Microphone` in `app/src/controls.tsx` toggle `Settings.microphone.enabled` (`wanted`), and keep `Sup`'s `stopCapture` resetting `Settings.microphone.enabled.set(false)` on dial failure/unmount. While `dvr.mode === "dvr"` and `Settings.microphone.enabled` is true, display the mic as paused (`"Mic paused while replaying"`) so toggling it off clears `wanted` without enabling capture, and returning to `LIVE` resumes capture iff `wanted` is still `true`.
- **Compact time-travel control (`app/src/controls.tsx`)**:
  - Add a compact `-15s` rewind button in the room toolbar (disabled when no remote broadcasts are active). Clicking `-15s` enters DVR 15 seconds behind live and reveals a compact floating bar with `-15s`, `-30s`, `Pause`/`Play`, live offset readout (`-0:15`), `"Mic paused"` notice (when `Settings.microphone.enabled` is on), and a prominent `LIVE` button.
- **Tests**:
  - Deterministic unit tests (`Manual` clock from `@moq/clock/test`) covering `Dvr` lag clamping to 30 s, skew-free media-time `seek(Duration)` across multiple remote tiles with mismatched peer clocks, rapid double-click `-15s` -> `-30s` seeks while the first seek's playhead is still settling, pausing past 30 s and clamping/re-seeking in lockstep on resume, holding late-arriving tiles muted/hidden during DVR until `live()` restores them, and toggling mute during DVR never turning `local.core.microphone.enabled` on while still preventing mic restore on `live()`.
  - Browser media test in `app/test/media.browser.ts` against the local relay: peer A publishes video+audio for several seconds, peer B triggers rewind, verifies remote `Watch.Player` switches to `"dvr"` and replays earlier frames from the relay cache while peer A stays live, then snaps back to `"live"`.

## Related

- [Bump moq/ submodule for browser A/V sync and archive rewind](/quest/m2/bump-moq-for-dvr-rewind.md) - brings upstream browser A/V sync fixes (`moq#13878`) and archive rewind (`moq#13386`)
- [Instant local -15s clips from the MoQ relay cache](/quest/m2/instant-relay-cache-clips.md)
- [Adopt upstream @moq/room and @moq/watch hooks to drop shadow wrappers](/quest/m2/adopt-moq-room-audio-hooks.md)
- [Live captions from moq.pro transcripts](/quest/m2/live-captions.md) - captions follow `Watch.Player`'s `sync` clock automatically during DVR replay
