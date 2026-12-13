# [S] Clean start/join landing page and room-level Inspect MoQ

## Goal

`/` is a clean, fast start/join landing page (like Google Meet) that introduces
Hang as an open-source Media over QUIC video conferencing showcase without
`FakeRoom` or public visitor streams, and every room exposes an obvious
**Inspect MoQ** toggle and an **Open 2nd tab** / invite action so solo visitors
can immediately see live MoQ announcements, datagram drags, spatial audio, and
simulcast switching.

## Plan

Decided 2026-12-12 (maintainer, `/quest-plan`):

- ✅ Replace `FakeRoom` with a clean start/join landing page on `/` (no live
  canvas or random-visitor room on `/`) and put **Inspect MoQ** and "Open 2nd
  tab" inside rooms (rejected: read-only `bbb.hang` canvas on `/`; shared public
  room on `/`; always-visible inline tutorial table on `/`).

Implementation:

- **Landing page (`app/src/about.tsx` / `/`)**:
  - Delete `app/src/room/fake.ts` and the 115-step `FakeRoom` simulation.
  - Keep a crisp, playful hero explaining Hang in one sentence ("Video
    conferencing over Media over QUIC. Every camera, microphone, screen share,
    chat message, and cursor travels through MoQ. No WebRTC."), primary actions
    to start a new random room or join an existing room name, and links to
    GitHub source (`https://github.com/moq-dev/hang.live`) and `https://moq.dev`.
  - Keep the landing page lightweight with no WebGL canvas or relay connection
    until a visitor enters a room.
- **Room-level showcase ergonomics**:
  - Promote the existing telemetry HUD (`Settings.debug.tracks` in
    `app/src/room/debug.ts`) to a first-class **Inspect MoQ** button in the room
    controls (`app/src/controls.tsx` / header) instead of hiding it inside
    Settings, preserving its zero-overhead rule while off.
  - Add a quick "Open 2nd tab" / "Copy room link" action in the room header or
    empty-room prompt so a single visitor can verify multi-peer announcements,
    spatial audio panning, datagram dragging, and simulcast zoom immediately
    (relying on per-tab guest identity).
- Verify on the real surface with `just dev` and `just ci`: `/` renders cleanly
  without WebGL errors, starting a room opens `/@<room>`, "Open 2nd tab" joins
  as a distinct peer, and toggling **Inspect MoQ** shows live tracks and
  rendition switches.

## Required

- [Delete accounts, persistence, and favorites; stateless token Worker and per-tab guest identity](/quest/m1/delete-accounts-and-persistence.md) - removes signed-in Home routing and enables per-tab guest identity
- [Delete memes, TTS, onboarding tutorial, and markdown chat](/quest/m1/delete-memes-tts-and-markdown-chat.md) - removes `FakeRoom` meme/TTS callers and modal onboarding

## Related

- [Add hang.live back to moq.dev demos](/quest/m1/moq-dev-demos.md) - promotes the updated landing page and showcase on `moq.dev`
- [MoQ Network X-Ray](/quest/m2/network-xray.md) - adds health grades, publisher stats, downlink grant, and audio jitter to the Inspect MoQ HUD
