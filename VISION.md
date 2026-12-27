# Vision

Hang is a personal vendetta against WebRTC disguised as a weird, fun video call.

WebRTC is great at Google Meet and miserable off the happy path—which is why every video call is the same rigid grid. Hang proves browser conferencing works on [Media over QUIC](https://moq.dev) (WebTransport, WebCodecs, WebAudio, WebGL) with **zero WebRTC**: cameras, mics, screen shares, chat, cursors, and wobbling tiles all ride on one protocol.

## What Hang Is For

Hang started with product ambitions and burned them down on purpose. There is **zero intent to build a SaaS product**. It has two jobs:

1. **Make MoQ undeniable in five seconds.** Open a link and a second tab (or invite a friend) to see and hear what one pull-based protocol for media, data, and interop beats WebRTC + SFUs + HLS on.
2. **Dogfood `moq-dev/moq` until building on it feels effortless.** Success means an outsider can read Hang's source and build their own app without copying hundreds of lines of media, room, or telemetry plumbing. Ugly glue or internal-API workarounds are bugs in `@moq/*`—fix them upstream and delete Hang's copy.

## Bets Worth Defending

- **Break out of the boring grid.** Keep the WebGL2 scene, wobbling tiles, spatial audio, datagram cursors, and moving each other's tiles. Owning the render loop instead of hiding behind `<video>` is the point.
- **Open interop, no gateways.** A room is a signed prefix on `cdn.moq.dev`. Browsers, OBS, FFmpeg, GStreamer, and `moq` CLI publish as tiles or record any participant to MP4—no custom SFU.
- **Pull-based and on-demand.** Nothing streams until subscribed: zooming pulls HD simulcast, [MoQ Boy](https://moq.dev/boy) connects only on click while alone, and captions (then translation) come from `moq.pro` only while CC is on.
- **Legible transport.** **Inspect MoQ** shows `QUIC`/`WS`, simulcast shifts (`sd → hd`), tracks, and health grades—with generic grading and stats moving upstream into `@moq/watch`.
- **Radical simplicity.** One stateless Worker signs short-lived tokens, each tab gets its own guest identity, `/@room` joins directly with camera/mic off, and every merge ships to production through smoke-checked versions.

## Anti-Goals

- **Product sprawl:** No accounts, OAuth, D1/R2, favorites, native/Tauri apps, self-hosted relays, E2EE, local AI speech (Whisper/TTS), memes, markdown chat, chimes, pre-join lobbies, or staging/release ceremony.
- **Public rooms on `/`:** Keep `/` a clean start/join page—never drop strangers into an unmoderated live room.
- **Local `@moq/*` shims:** Never copy what belongs in `moq-dev/moq` or depend on unexported internals; shrink Hang by upstreaming.
- **Over-hardening and speculative moonshots:** Prefer deleting 30–50% of code over clever state machines. Without demand from live calls, skip `?watch` town-hall modes, latency dials, DVR rewind, relay-cache clips, JSON diagnostic dumps, wall-clock latency guesswork, manual rendition pickers, and unprofiled GPU/ABR knobs.
