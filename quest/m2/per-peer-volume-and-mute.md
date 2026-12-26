# [S] Per-peer tile volume and local mute controls

## Goal

Let visitors mute or adjust the volume of any individual remote tile (`WatchBroadcast` camera or screen share) directly on the tile without muting the whole room, stopping audio downloads for locally muted peers via `@moq/watch` and composing per-tile gain cleanly with the room's master speaker controls.

Non-goals: persisting per-peer volume/mute across reloads (Hang is a stateless guest room with per-tab random identities, so per-tile overrides stay in-memory for the session), output device selection (`setSinkId`), Music / Original Sound mode, `M`/`Space` keyboard hotkeys, bounded interactive playout delay, iOS `navigator.audioSession`, or changes to the existing "Tap to enable sound" banner.

## Plan

Decided 2026-12-26 (maintainer, `/quest-import` of [#254](https://github.com/moq-dev/hang.live/issues/254)):
- ✅ Plan only per-peer tile volume and local mute for Hang, dropping the remaining items from `#254` as duplicates (`drop-preview-lobby.md` autoplay banner, existing PCM/mute verification in `app/test/media.browser.ts`), upstream-held (`navigator.audioSession` held in `moq-dev/moq` `quest/0.22.x/adaptive-opus-bitrate.md`), upstream-blocked (`Publish.Source.Microphone` hardcoded `kind: "voice"`, `RoomLocal` missing `microphone.muted`, `moq#13803` bounded delay, `0.24` shared mixer `setSinkId` and limiter), or consumer-product overhead / UX collision (`M` colliding with type-anywhere-to-chat in `app/src/controls.tsx:820-839`) (rejected: adding a waiting quest for bounded delay plus upstream filings for `setSinkId`/PTT/Music; planning all non-duplicate Hang-side items; closing `#254` completely).
- ✅ Use a `0–100%` (`0..1`) per-peer attenuation slider with `gain = roomVolume * peerVolume` (matching `@moq/room` `Member.volume`'s `0..1` contract, avoiding any slider dead zone at `200%` master volume, and adding no new `>2.0x` clipping before `moq`'s `0.24` limiter lands), and store per-peer `muted`/`volume` signals in a `Room`-lifetime in-memory map keyed by identity/kind so overrides survive reconnects, alias switches, and screen-share restarts (rejected: `0–200%` uncapped product up to `4.0x`; `0–200%` capped at `2.0x`; per-`WatchBroadcast` ephemeral signals that reset on rejoin).

Implementation guidance:
- **Room-lifetime per-peer audio overrides (`app/src/room/index.ts`, `app/src/room/watch.ts`)**:
  - Maintain an in-memory map on `Room` (`Map<string, { muted: Signal<boolean>; volume: Signal<number> }>`) keyed by normalized broadcast identity and kind: parse `path` with `Paths.parse(path)` from `@moq/room` (`moq/js/room/src/path.ts:51-59`) to get `${parsed.identity}/${parsed.kind}` (so `alice/camera` and `alice/camera.hang` share one key while `alice/screen` stays independent), falling back to `path` for external/BYO broadcasts without a room kind. Pass the entry's `muted` and `volume` signals into `WatchBroadcast` from `Room.#addRemote` (`app/src/room/index.ts:159-166`) so a muted or attenuated peer stays muted/attenuated across transient disconnects/rejoins, alias switches, and screen-share restarts, while still resetting cleanly when leaving the room or reloading.
  - Accept optional `muted?: Signal<boolean>` and `volume?: Signal<number>` on `WatchBroadcastProps` (defaulting to `new Signal(false)` and `new Signal(1)` when omitted in standalone tests), exposed as writable `muted` and `volume` signals on `WatchBroadcast` (matching `@moq/room` `Member`'s naming so [adopt upstream @moq/room and @moq/watch hooks](/quest/m2/adopt-moq-room-audio-hooks.md) can sync from the same `Room` map onto each recreated `Member`, or wire directly onto `Member` if that quest lands first).
  - Add a small helper (matching `Speaker.load`'s `setVolume` behavior in `app/src/speaker.ts:30-39` on a `0..1` range with `step: 0.01`): setting `0` flips `muted` to `true` while preserving the last non-zero `volume` for the next unmute; setting any finite value in `(0, 1]` updates `volume` and sets `muted` to `false`.
  - Update `WatchBroadcast`'s `Watch.Player` `audio.muted` wiring (`app/src/room/watch.ts:71-73`) from `!effect.get(props.audio)` to `!effect.get(props.audio) || effect.get(this.muted)`, so locally muting a peer stops downloading and decoding their audio track while keeping the room's other peers audible.
- **Composed gain in `Audio` (`app/src/room/audio.ts`)**:
  - Extract a pure `effectiveGain(roomEnabled, roomVolume, peerMuted, peerVolume)` helper returning `0` when `!roomEnabled || peerMuted`, and `roomVolume * peerVolume` otherwise (with `peerVolume` in `[0, 1]`, so total gain stays bounded by `roomVolume` without creating a slider dead zone when room volume is boosted above `100%`).
  - Use `effectiveGain` in both the reactive `fade()` effect (`app/src/room/audio.ts:74-80`) and the initial `new GainNode(root.context, { gain: ... })` seed in `Audio.#runOutput` (`app/src/room/audio.ts:89`), so a peer muted before their audio root connects never pops audible for 200 ms.
  - Leave local `publish` tiles unaffected (never output to speakers) and leave the `game` tile on its existing `Cabinet` mute control (`app/src/room/game.ts:66`, `app/src/room/cabinet.ts:174-184`).
- **Per-tile overlay control (`app/src/room/broadcast.ts`, new compact helper or `app/src/room/name.ts` sibling)**:
  - Mount a compact overlay only for `source.role === "watch"` tiles (skipped in `Space` profile mode if still present), positioned via `Broadcast.overlay` (`app/src/room/broadcast.ts:177-194`) at the tile's **bottom-right** corner (`bottom-2 right-2`) so it stays clear of `Name` (top-left), `Debug`'s health/rendition column (top-right), and `Debug`'s stats panel (bottom-left).
  - Hide the control once `!broadcast.visible` (so departing `#rip` tiles do not carry floating buttons offscreen).
  - Show a compact circular mute toggle button (`icon-[mdi--volume-high]` / `icon-[mdi--volume-off]`, `role="switch"` or `aria-pressed`, accessible label naming the peer) that reveals a compact volume slider (`min={0}`, `max={1}`, `step={0.01}`, accessible label naming the peer) on hover or keyboard focus of the control (and on tap/toggle on touch devices).
  - Visibility rules: reveal on tile hover (mirroring `Name.#hovering`, wired from `Space.#hover` alongside `Name`), while pointer or keyboard focus is inside the control, or on coarse-pointer devices (`window.matchMedia?.("(pointer: coarse)").matches`); when the peer is locally muted or attenuated below `100%`, keep the compact button visibly badged even when unhovered so visitors never lose track of a muted peer.
  - Drag/input safety: stop `mousedown`/`touchstart`/`wheel` propagation inside the control so clicking mute or dragging the slider never starts a tile drag or zoom, and on primary-button `mousedown` (`event.button === 0`) outside the control, temporarily set `pointer-events: none` until `mouseup`/`blur` (matching `Cabinet.#corner` and media-metadata-and-input-races) so dragging another tile past the button never catches on it.
- **Tests**: Add unit tests covering `effectiveGain` composition, `Room`-level override persistence across peer leave/rejoin, alias switch (`camera` vs `camera.hang`), and screen-share restart, `WatchBroadcast` local `muted` gating `Watch.Player`'s audio mute signal independently of room audio, slider-to-zero mute + unmute restoring the prior non-zero volume, and overlay visibility/pointer-events/accessibility behavior (including hiding when `!broadcast.visible`).

## Closes

- [#254](https://github.com/moq-dev/hang.live/issues/254)

## Related

- [Adopt upstream @moq/room and @moq/watch hooks to drop shadow wrappers](/quest/m2/adopt-moq-room-audio-hooks.md) - shares `muted`/`volume` signal naming so migration onto `@moq/room` `Member` stays 1:1
