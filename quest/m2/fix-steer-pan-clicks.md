# [XS] Anchor stereo pan ramps in steer() to eliminate panning clicks

## Goal

Eliminate audible stereo-pan snap and zipper clicks when room tiles move by anchoring `panner.pan` to its current value at `now` before scheduling linear ramps in `steer()`, with a deterministic unit test covering repeated frame-rate pan updates and cleanup.

Non-goals: unifying `Sound`'s notification `AudioContext` (superseded by [drop notification sounds, Git LFS, and redundant SVGs](/quest/m2/drop-sounds-lfs-extra-svgs.md), which deletes `Sound`/`PannedSound` and all chimes), or adding playback/microphone limiters in Hang (master playback limiting belongs upstream in `@moq/watch`'s shared mixer per [moq-dev/moq#14139](https://github.com/moq-dev/moq/issues/14139), and >100% microphone gain soft-clipping belongs upstream in `@moq/publish` per [moq-dev/moq#14316](https://github.com/moq-dev/moq/issues/14316)).

## Plan

Decided 2026-12-26 (maintainer, `/quest-import` of [#253](https://github.com/moq-dev/hang.live/issues/253)):
- ✅ Plan only the immediate `steer()` anchor fix here, drop the obsolete `Sound` `AudioContext` item (superseded by `drop-sounds-lfs-extra-svgs.md`), leave master playback limiting to upstream `moq-dev/moq` (`quest/0.24/browser-shared-audio-mixer.md` / `#14139`), and file [moq-dev/moq#14316](https://github.com/moq-dev/moq/issues/14316) for `@moq/publish` `Gain` soft-clipping above 100% (rejected: capping Hang's mic and speaker sliders to 100%; adding a temporary per-tile `DynamicsCompressorNode` in `audio.ts`; closing `#253` without fixing `steer()` until `adopt-moq-room-audio-hooks.md` lands).

Implementation guidance:
- **Verified bug (`app/src/room/sound.ts:32-35`)**: `steer()` schedules `panner.pan.linearRampToValueAtTime(...)` and registers `effect.cleanup(() => panner.pan.cancelScheduledValues(panner.context.currentTime))` without anchoring `panner.pan.setValueAtTime(panner.pan.value, now)`. Because `Broadcast.step()` (`app/src/room/broadcast.ts:276-277`) updates `audio.pan` on animation frames while tiles move (`app/src/room/audio.ts:69-72`), cancelling without an anchor lets `linearRampToValueAtTime` ramp from the prior anchor (often `t = 0`), causing audible pan snaps and zipper clicks.
- **Fix (`app/src/room/sound.ts`, or `app/src/room/audio.ts` if `drop-sounds-lfs-extra-svgs.md` landed first)**:
  - Reuse `fade(panner.pan, Math.max(-1, Math.min(1, pan)), panner.context)` (which cancels scheduled values at `now`, anchors `setValueAtTime(param.value, now)` — also preventing a first-ramp jump from `t = 0` — and ramps to the clamped target over `FADE_TIME`).
  - Keep a cancel-and-hold cleanup matching upstream `@moq/watch` `Audio.Emitter` (`moq/js/watch/src/audio/emitter.ts:96-102`): in `effect.cleanup()`, read `const now = panner.context.currentTime; const current = panner.pan.value;`, call `panner.pan.cancelScheduledValues(now)`, and call `panner.pan.setValueAtTime(current, now)` so tearing down the effect holds the panner at its current position rather than snapping back.
  - Note on quest ordering: if [adopt upstream @moq/room and @moq/watch hooks](/quest/m2/adopt-moq-room-audio-hooks.md) has already landed and deleted Hang's local `StereoPannerNode` output graph, this quest is superseded and can be dropped.
- **Tests**: Add a deterministic unit test (in `app/src/room/sound.test.ts`, or `app/src/room/audio.test.ts` if `sound.ts` has been removed) with a mock `AudioParam` recording call order and arguments, verifying that `steer()` clamps out-of-range pan values to `[-1, 1]`, anchors `setValueAtTime(currentValue, now)` before `linearRampToValueAtTime(clamped, now + FADE_TIME)` on both the initial call and repeated rapid updates, and cancels-and-holds on effect disposal.

## Closes

- [#253](https://github.com/moq-dev/hang.live/issues/253)

## Related

- [Drop notification sounds, Git LFS, and redundant SVGs](/quest/m2/drop-sounds-lfs-extra-svgs.md) - deletes `Sound`/`PannedSound` and notification `.opus` files, superseding `#253`'s `Sound` `AudioContext` item
- [Adopt upstream @moq/room and @moq/watch hooks to drop shadow wrappers](/quest/m2/adopt-moq-room-audio-hooks.md) - later replaces Hang's local `GainNode`/`StereoPannerNode` output graph with `@moq/watch` `Audio.Emitter` `pan`
- [moq-dev/moq#14139](https://github.com/moq-dev/moq/issues/14139) - upstream shared playback mixer master soft-knee limiter (`quest/0.24/browser-shared-audio-mixer.md`)
- [moq-dev/moq#14316](https://github.com/moq-dev/moq/issues/14316) - upstream follow-up for `@moq/publish` `Gain` soft-clipping when `volume > 1`
