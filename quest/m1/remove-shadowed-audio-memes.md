# [XS] Remove shadowed audio meme assets

## Goal

The four unreachable audio meme entries (`brb`, `error`, `hello-there`, `huh`) and their MP3 files are removed so dead assets are no longer shipped in `app/public/meme/`.

## Plan

Decided 2026-12-01 (maintainer, `/quest-import` adversarial triage): ✅ keep in `m1` as a zero-risk dead-asset cleanup (rejected: close).

- Remove `brb`, `error`, `hello-there`, and `huh` from `AUDIO` in `app/src/room/meme.ts:51, 60, 64, 66` (all four keys exist in `VIDEO` at lines 105, 150, 177, 186, are filtered out in `app/src/components/meme-selector.tsx:140-145`, and are unreachable in `load()` at `app/src/room/meme.ts:1325-1334`).
- Delete the four corresponding MP3 files (`be-right-back.mp3`, `error.mp3`, `hello-there.mp3`, `huh.mp3`) under `app/public/meme/` after confirming nothing else references them.

## Closes

- [#134](https://github.com/moq-dev/hang.live/issues/134)
