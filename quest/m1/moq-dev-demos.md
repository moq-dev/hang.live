# [S] Add hang.live back to moq.dev demos

## Goal

Once Hang is simplified, reliable, and running on `moq.pro`, `hang.live` is
listed again across `moq.dev` and the MoQ documentation demos as an open-source
spatial video conferencing showcase built on MoQ.

## Plan

Decided 2026-11-25 (maintainer): add Hang back to `moq.dev` demos once it is
fixed up.
Decided 2026-12-12 (maintainer, `/quest-plan`): ✅ wait until the simplified
stateless showcase and clean start/join landing page ship before promoting
`hang.live` on `moq.dev`, and describe Hang as a live MoQ showcase (rejected:
promote the legacy accounts/FakeRoom site first).

- Cut a [release](/CONTRIBUTING.md#releases) if `hang.live` is behind `main`, then verify
  `https://hang.live` end to end in a real browser against `moq.pro`
  (start/join landing page, two-tab guest join, camera/mic toggle recovery,
  screen share, spatial dragging/zoom, plain-text chat, and Inspect MoQ HUD).
- Open a follow-up PR in `moq-dev/moq` linking `https://hang.live` back into the
  demo listings with updated showcase positioning:
  - [`doc/bin/demo.md`](/moq/doc/bin/demo.md) (alongside Web demo, MoQ Boy, and CARLA)
  - [`doc/setup/examples.md`](/moq/doc/setup/examples.md) and [`doc/index.md`](/moq/doc/index.md) (conferencing / `@moq/room` live
    demo)
  - [`demo/web/`](/moq/demo/web/README.md) ("Other demos" links on `moq.dev`)
- Keep Hang's own landing links pointing to `https://moq.dev`,
  `https://github.com/moq-dev/moq`, and `https://github.com/moq-dev/hang.live` so visitors can move cleanly between both
  sites.

## Required

- [Finish staging and ship the first release](/quest/m1/deploy-staging-and-release.md) - the simplified site must reach `hang.live` before it is promoted, and a release needs a green staging deploy
