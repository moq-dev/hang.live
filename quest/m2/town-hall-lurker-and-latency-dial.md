# [M] Silent-until-you-speak town-hall scaling and per-viewer latency dial

## Goal

Let any Hang room URL scale from a 2-person call to a large watch-only audience via `?watch` links with zero announces and one-click in-place stage promotion on the same URL, while letting every viewer independently choose their playout latency/stability budget (`Live`, `Smooth 2s`, `Reliable 5s`) from the same relay broadcasts.

Non-goals: server-side audience counters or Durable Objects, moderated speaker-approval ACLs, automatic silent entry on plain `/@room` URLs without `?watch`, or thumbnail gallery rails for >20 simultaneous active cameras.

## Plan

Decided 2026-12-26 (maintainer, `/quest-plan` and PR `#274` review):
- ✅ Make silent zero-announce audience mode explicit via `?watch` links (plus `"Copy watch link"` and one-click in-place `"Join stage"` promotion), keeping ordinary `/@room` URLs predictable so small-to-medium meetings (e.g. 9–15 people) still show every participant's avatar immediately (rejected: auto-silencing visitors past an arbitrary 8-broadcaster threshold, which makes the 9th person in an ordinary meeting invisible; prompting at join; forcing a separate webinar URL or reconnect to speak).
- ✅ Add an optional `role?: "speaker" | "viewer"` field to `POST /room/:room/join` and omit `path` (`path?: string` on `Protocol.Grant`) on viewer grants so `?watch` links get renewing 10-minute subscribe-only `@moq/auth` tokens with no empty-string sentinel and full mixed-version compatibility, upgrading in place via `moq-lite-07` in-band `AUTH` renewal on `"Join stage"` (rejected: returning magic `path: ""`; reusing `POST /room/:room/external`'s 4-hour non-renewing token).
- ✅ Expose a session-scoped per-viewer playout latency preset (`Live` = `"auto"`, `Smooth` = `2s`, `Reliable` = `5s`) wired directly to every `WatchBroadcast`'s `Watch.Player` `delay` input, resetting to `"auto"` on reload so visitors never stay stuck on a multi-second buffer in their next call (rejected: persisting a fixed 5 s delay in `localStorage`; exposing an arbitrary raw-millisecond input).

Implementation guidance:
- **Worker subscribe-only viewer grants (`app/src/protocol.ts`, `app/worker/room.ts`, `app/src/api.ts`, `app/src/join.ts`)**:
  - Extend `Protocol.JoinRequest` with optional `role?: "speaker" | "viewer"` and make `Protocol.Grant.path` optional (`path?: string`, present for speakers and omitted for viewers).
  - In `app/worker/room.ts`: validate `role` when present (`400` on invalid values; omitted defaults to `"speaker"` for mixed-version compatibility with open tabs). For `role === "viewer"`, sign `@moq/auth` claims with `{ subscribe: [""] }` only (no `publish` claim) and return `{ relay, token, lifetime }` without `path` (ignoring `secret`, since viewers hold no publish identity). For `role === "speaker"` (or omitted), keep today's `{ subscribe: [""], publish: [path] }` grant.
  - In `Join` (`app/src/join.ts`): keep `identity` at `PENDING` whenever `grant.path === undefined` while still populating `tokens` and `connection.url`. Support promoting an active viewer session to `"speaker"` in place: cancel the viewer renewal loop, request `Api.join(room, signal, "speaker")`, set `identity` from `grant.path`, and push the upgraded token into `tokens` so `Moq.Connection` delivers it via in-band `AUTH` on `moq-lite-07` without dropping the session.
- **Explicit `?watch` audience mode & in-place stage promotion (`app/src/room/local.ts`, `app/src/room/index.ts`, `app/src/sup.tsx`, `app/src/layout/app.tsx`)**:
  - Replace `enabled: true` on `RoomLocal` (`app/src/room/local.ts:34`, landed by `#258`) with a reactive `onStage` signal (`true` on normal `/@room` links, `false` when the URL query includes `watch`, e.g. `/@room?watch` or `/@room?watch=1`). Keep `<App>` in `app/src/sup.tsx` mounted directly once the grant arrives regardless of `onStage`.
  - Gate adding `this.local.camera` to `Space` (`app/src/room/index.ts:55-58`) on `onStage` so `?watch` visitors announce zero broadcasts and show no empty local avatar tile.
  - Clicking `"Join stage"` (a compact pill in the bottom toolbar while `!onStage`), toggling Camera/Microphone/Screen, or submitting Chat upgrades the grant to `"speaker"` (if needed), strips `watch` from the address bar via `history.replaceState`, and flips `onStage` to `true`.
  - Update `"Copy link"` (`app/src/layout/app.tsx:30-35`) to copy `${location.origin}${location.pathname}` (stripping `?watch` so a promoted speaker never accidentally hands out a watch-only link to a co-speaker), and add a `"Copy watch link"` action beside it copying `${location.origin}${location.pathname}?watch`.
  - Suppress the lone-visitor MoQ Boy offer (`Room.#runGame`, `app/src/room/index.ts:127-138`) while `!onStage` or once the host has copied a watch link in this room (since silent `?watch` viewers announce nothing to `whileAlone`), without suppressing it merely because a lone visitor on a plain `/@room` link turned on their camera or microphone.
- **Per-viewer playout latency dial (`app/src/settings.tsx`, `app/src/room/watch.ts`, `app/src/controls.tsx`)**:
  - Add an in-memory `Settings.playback.delay = new Signal<Watch.Delay>("auto")` (not persisted in `localStorage`) and wire `delay: Settings.playback.delay` into `WatchBroadcast`'s `Watch.Player` constructor (`app/src/room/watch.ts`).
  - Add a compact `"Playout Buffer"` selector (`Live`, `Smooth (2s)`, `Reliable (5s)`) in `Modal` (`app/src/settings.tsx`) and show a subtle clickable badge (`2s buffer` / `5s buffer`) in the room header/toolbar whenever non-`"auto"` is active.
- **Tests**:
  - Worker tests (`app/worker/room.test.ts`): verify `role: "viewer"` mints a JWT with `subscribe: [""]`, zero `publish` grants, and no `path` field; missing `role` preserves speaker grants; invalid `role` returns `400`.
  - Unit tests (`Manual` clock): verify `?watch` enters with `local.core.enabled === false` (zero announces) and no local tile, clicking `"Join stage"` or toggling mic/cam upgrades to `"speaker"` in place and removes `?watch` from the URL, `"Copy link"` omits `?watch`, MoQ Boy is suppressed while `!onStage` or after copying a watch link (but still offered when alone on a plain `/@room` link with camera on), and changing `Settings.playback.delay` updates `WatchBroadcast`'s `Watch.Player` delay reactively.

## Related

- [Instant -30s room time-travel (live-to-DVR scrub)](/quest/m2/room-time-travel-dvr.md)
- [Surface playout latency, transport metrics, demo telemetry, and diagnostics export](/quest/m2/latency-and-diagnostics-hud.md)
- [Cap external publishers' bitrate](/quest/m2/external-rate-cap.md)
