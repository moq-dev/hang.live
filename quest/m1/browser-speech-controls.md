# [S] Apply room mute, speaker volume, and teardown to browser speech

## Goal

Browser `speechSynthesis` announcements honor `Settings.audio.volume` and stop immediately when the room is muted, TTS is disabled, or the room is closed.

## Plan

Decided 2026-12-01 (maintainer, `/quest-import` adversarial triage): ✅ keep in `m1` because `/quest/m2/tts-phonon.md` retains `speechSynthesis` as Low quality (rejected: close).

- In `app/src/room/tts/index.ts:179-193`, set `utterance.volume = enabled ? Math.min(Math.max(Settings.audio.volume.peek() / 2, 0), 1) : 0` (matching `Sound.#runGain` in `app/src/room/sound.ts:89`, where the speaker slider spans `0..2` / 0-200%) and keep the existing mute guard.
- Watch `this.#audible` (and TTS enabled/quality state) and call `speechSynthesis.cancel()` whenever audio becomes muted, TTS is turned off, or `TTS.close()` (`app/src/room/tts/index.ts:236-238`) runs.
- Add unit tests mocking `speechSynthesis` to verify volume scaling and cancellation on mute, disable, and teardown.

## Closes

- [#123](https://github.com/moq-dev/hang.live/issues/123)

## Related

- [TTS on Phonon](/quest/m2/tts-phonon.md) - replaces Kokoro for High while keeping this `speechSynthesis` path for Low
