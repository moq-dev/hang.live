# [M] Delete memes, TTS, onboarding tutorial, and markdown chat

## Goal

Hang ships with zero meme assets or slash commands, zero TTS engines
(`kokoro-js` and browser `speechSynthesis`), no modal onboarding tutorial, and
plain-text chat bubbles without a markdown WebWorker or HTML sanitizer.

## Plan

Decided 2026-12-12 (maintainer, `/quest-plan`):

- ✅ Delete all memes and slash commands and switch chat bubbles to plain text
  (rejected: keep 5-10 small slash commands; keep memes and markdown chat).
- ✅ Delete all TTS including browser `speechSynthesis` and drop
  `tts-phonon.md` (rejected: keep browser `speechSynthesis`; keep `tts-phonon.md`).

Implementation:

- **Memes**:
  - Delete `app/public/meme/` (all 134 LFS assets), `app/src/room/meme.ts`,
    `app/src/room/meme.test.ts`, `app/src/components/meme-selector.tsx`, and
    `app/src/components/another-one.tsx` (plus any callers).
  - Remove meme texture slots, chroma-key uniforms, and meme overlay playback
    from `app/src/room/gl/broadcast.ts`, `app/src/room/video.ts`,
    `app/src/room/broadcast.ts`, `app/src/room/sound.ts`, and `app/src/controls.tsx`.
  - Remove `Settings.meme` from `app/src/settings.tsx` and check whether
    `useMediaCaption: off` in `biome.jsonc` can be re-enabled.
- **TTS**:
  - Delete `app/src/room/tts/` (`index.ts`, `kokoro.ts`, `progress.ts`,
    `worker.ts`), `kokoro-js` from `app/package.json` and `bun.lock`, ONNX
    Runtime asset handling in `app/vite.config.ts`, `Settings.audio.tts`, and
    all `sound.tts` wiring in `app/src/room/{sound,space,index}.ts` and
    `app/src/settings.tsx`.
  - Keep lightweight Web Audio notification chimes in `sound.ts` if still used
    for mic/screen toggles, and update `app/src/privacy.tsx` to remove Hugging
    Face and browser speech disclosures.
- **Onboarding tutorial**:
  - Delete `app/src/components/tutorial.tsx`, `Settings.tutorial`, and its
    mount in `app/src/layout/app.tsx`.
- **Plain-text chat**:
  - Delete `app/src/room/chat-worker.ts`, `marked`, `dompurify`, `comlink` (if
    unused after deleting both TTS and chat workers), and any markdown/HTML
    sanitization helpers in `app/src/room/sanitize.ts` that only served chat
    HTML (keeping avatar URL sanitization).
  - Render chat bubbles as plain `textContent` in `app/src/room/chat.ts`.
- Verify `just ci` passes (including `fallow` dead-code/unused-dependency check)
  and `bun audit --prod` no longer reports `kokoro-js` / `sharp` advisories.

## Closes

- [#123](https://github.com/moq-dev/hang.live/issues/123)
- [#134](https://github.com/moq-dev/hang.live/issues/134)

## Related

- [Derive room badge count from participant identities](/quest/m1/room-identity-presence.md) - scoped to participant badge count without TTS announcements
- [AI voice agent showcase](/quest/m2/ai-voice-agent.md) - waits on the maintainer to resume it after dropping local TTS
