# m2: MoQ showcase features and upstream SDK adoption

## Goal

Demonstrate what Media over QUIC makes easy that WebRTC and HLS struggle with
(real-time transport and media telemetry, external OBS/CLI interoperability,
synchronized on-demand captions, and datagram-driven spatial interactivity)
while migrating Hang onto public `@moq/*` APIs so third-party apps can follow
the same patterns without copying internal plumbing.

## Plan

Reusable media, room, JSON, and capture pieces belong upstream in `moq-dev/moq`
and are consumed here through the pinned `moq/` submodule. Each child quest is
independently shippable.

Pruned on 2026-12-26 to avoid over-hardening and speculative state machinery
(do not re-propose without clear user demand): room-wide `-30s` DVR time-travel,
instant `-15s` relay-cache MP4 clips, `?watch` town-hall mode with a manual
playout-latency dial, diagnostic JSON export / wall-clock latency guesswork /
MoQ Boy `Inspect MoQ` HUD, and per-tile manual quality pickers, dynamic QUIC
priority scaling, or tile-relative pointer coordinates.
