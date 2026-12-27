# Hang quests

## Goal

Make Hang a lean, reliable, modern showcase for Media over QUIC: a stateless
spatial video conferencing demo on `moq.dev` that surfaces live MoQ behavior,
keeps reusable media and protocol logic upstream in `moq-dev/moq`, and avoids
consumer-product overhead (accounts, persistence, memes, local TTS, E2EE).

## Plan

- Hang is web-only and uses `cdn.moq.dev` for production relays, keeping `dev/` for
  local development.
- `m1`: `moq/` tooling modernization, deleting accounts/D1/R2/favorites, memes,
  TTS, markdown chat, and `FakeRoom`, plus a clean start/join landing page,
  per-tab guest identity, and remaining WebGL/UI/API fixes.
- `m2`: MoQ showcase features (Inspect MoQ / Network X-Ray, OBS/CLI interop,
  live captions) and upstream `@moq/*` SDK adoptions with a public-declarations
  check.
- `m3`: post-m2 upkeep and toolchain upgrades (such as adopting Bun 1.5 once upstream carries it).
