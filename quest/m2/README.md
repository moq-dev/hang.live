# m2: MoQ showcase features and upstream SDK adoption

## Goal

Demonstrate what Media over QUIC makes easy that WebRTC and HLS struggle with
(real-time transport and media telemetry, external OBS/CLI interoperability,
synchronized on-demand captions, datagram-driven spatial interactivity) while
migrating Hang onto public `@moq/*` APIs so third-party apps can follow the same
patterns without copying internal plumbing.

## Plan

Reusable media, room, JSON, and capture pieces belong upstream in `moq-dev/moq`
and are consumed here through the pinned `moq/` submodule. Each child quest is
independently shippable.

## Required

- [m1](/quest/m1/README.md) - the simplified, stateless baseline the showcase builds on
