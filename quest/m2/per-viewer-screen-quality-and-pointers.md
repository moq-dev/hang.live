# [M] Per-viewer quality/priority overrides, local zoom decoupling, and tile-relative pointers

## Goal

Give every viewer independent control over each remote tile's video subscription, rendition choice, and QUIC delivery priority—decoupling local zoom from remote tile resizing (even on locked tiles) so zooming into a shared screen upgrades only your simulcast rung and raises its QUIC priority, adding per-tile `Audio only` and rendition pinning, and upgrading live datagram cursors to tile-relative coordinates so collaborators point accurately onto shared screens regardless of layout, flip, or window aspect ratio.

Non-goals: replacing `@moq/room` `Local`'s upstream screen-share encoder ladder locally in Hang (filed upstream in [moq-dev/moq#14343](https://github.com/moq-dev/moq/issues/14343); once upstream adds on-demand 4K crisp / 1080p60 smooth screen renditions, Hang's rendition picker surfaces them automatically), or removing shared remote `(x, y)` tile dragging.

## Plan

Decided 2026-12-26 (maintainer, `/quest-plan` and PR `#274` review):
- ✅ Decouple wheel/pinch zoom (`s`) on remote tiles from peer move requests and from Remote Control `locked()` guards while keeping `(x, y)` dragging remote-movable, so every viewer can zoom into any shared screen to upgrade their own simulcast rung without resizing it for everyone else (rejected: keeping zoom room-wide or blocked by Remote Control; deleting remote `(x, y)` tile dragging, which reverses the Dec 2026 decision recorded in [audit-code.md](/quest/m3/audit-code.md)).
- ✅ Derive per-tile `Watch.Player` `video.priority` reactively from visual prominence (tile screen area + screen-share boost, clamped strictly below `Catalog.PRIORITY.audio`) rather than leaving every tile at identical default QUIC priority, and surface active priority in `Inspect MoQ` (rejected: static equal priorities across all tiles; letting video priority tie or exceed audio).
- ✅ Extend `hang/live.json` datagrams additively with optional `point?: { tile: string; u: number; v: number }` while continuing to send viewport `cursor` for mixed-version compatibility with open tabs during deploy spread (rejected: replacing `cursor` with a breaking schema change; publishing pointers on a separate datagram track).

Implementation guidance:
- **Local-only zoom on remote tiles, including locked tiles (`app/src/room/gesture.ts`, `app/src/room/peers.ts`, `app/src/room/broadcast.ts`, `app/src/settings.tsx`)**:
  - In `Gesture.wheel` (`app/src/room/gesture.ts:143`), allow zooming any remote tile even when `locked(tile)` is true, updating local `tile.position.s` without calling `#publish(tile)` to ask the peer to resize.
  - In two-finger pinch (`#pinchStart` at `app/src/room/gesture.ts:172`, `touchMove`, and `touchEnd`), allow pinching a locked remote tile to adjust local `s` only (skipping `#place` `(x, y)` translation and `#publish` while `locked(tile)` is true, and releasing the locked tile immediately in `touchEnd` when one finger lifts so the remaining finger never falls into one-finger dragging). On unlocked remote tiles, dragging `(x, y)` still calls `#publish(tile)`, which writes only `{ x, y }` (omitting `s`), and `Broadcast.#runLocation` ignores remote `location.s` on watched tiles so peers never overwrite a viewer's local zoom.
  - Update the Remote Control description in `app/src/settings.tsx:188` from `"Allow others to drag/resize your camera"` to `"Allow others to move your camera"`.
- **Per-tile `Audio only`, rendition pinning, and QUIC priority (`app/src/room/watch.ts`, `app/src/room/broadcast.ts`, `app/src/room/debug.ts`)**:
  - Expose writable signals on `WatchBroadcast`:
    - `videoEnabled = new Signal(true)` (ANDed with `props.video` into `Watch.Player`'s `visible` signal, so toggling `Audio only` sets `visible: "never"` and drops video downloads to zero bytes while keeping audio and the avatar tile live).
    - `rendition = new Signal<string | undefined>(undefined)` (when set, passed as `target: { name }` to `Watch.Player`, overriding automatic pixel-budget selection; when `undefined`, falls back to `Broadcast.#runTarget`'s `{ pixels }` selection).
    - `videoPriority = new Signal<number>(Catalog.PRIORITY.video)` wired into `Watch.Player` `video.priority`, with `audio.priority` pinned at `Catalog.PRIORITY.audio` (`80`, vs `Catalog.PRIORITY.video = 60` in `moq/js/hang/src/catalog/priority.ts`).
  - Compute `videoPriority` reactively in `Broadcast` from tile pixel fraction of the viewport plus a modest boost for screen shares (`Paths.parse(path)?.kind === "screen"`), bounded within `[Catalog.PRIORITY.video - 16, Catalog.PRIORITY.video + 16]` (`44..76`, strictly below `Catalog.PRIORITY.audio = 80`).
  - Add a compact per-tile quality selector (`Auto`, each enabled video catalog rendition label/size, and `Audio only`) to the remote tile hover/focus overlay alongside the per-peer audio control, and display the tile's active QUIC `prio` in `Inspect MoQ` (`app/src/room/debug.ts`).
- **Tile-relative collaborative pointers (`app/src/room/metadata.ts`, `app/src/room/space.ts`, `app/src/room/cursor.ts`)**:
  - Add optional `point?: { tile: string; u: number; v: number }` (`u`, `v` finite numbers clamped to `[0, 1]`, `tile` bounded string) to `LiveValue` and `LiveSchema` in `app/src/room/metadata.ts`, keeping `cursor?: Point` intact for older tabs.
  - In `Space.#onMouseMove` (`app/src/room/space.ts`), when the pointer hovers over a tile `b` (and is not dragging), compute tile-relative `(u, v)` within `b.bounds` and publish `{ tile: b.path, u, v }` alongside viewport `cursor` on `hang/live.json`. When hovering a local tile drawn mirrored (`flip: true` on local camera in `app/src/room/local.ts:64`, while viewers render unflipped unless the catalog sets `flip`), publish `1 - u` so remote viewers see the pointer on the matching side of the unmirrored video.
  - In `Cursor` (`app/src/room/cursor.ts`), reactively subscribe to `source.location.live.point` and `space.lookup` / target tile `bounds`: when `point` names a tile currently present and visible in the room, place the pointer inside that tile's local page rectangle (`tileRect.left + u * tileRect.width`, accounting for local mirror flip if the target tile is our own mirrored camera preview), falling back to viewport `cursor` when the referenced tile isn't present.
- **Tests**:
  - Deterministic unit tests (`Manual` clock) covering local-only remote wheel/pinch zoom on both unlocked and `locked()` tiles (no peer `s` request emitted, no `(x, y)` move on locked pinch or when lifting one finger from a locked pinch), `videoPriority` ordering and strict `< Catalog.PRIORITY.audio` bound (`44..76 < 80`), `Audio only` setting `visible: "never"` and rendition pinning setting `target.name`, and `LiveSchema` + `Cursor` tile-relative projection (including mirrored local camera `1 - u` mapping and fallback when the referenced tile is absent).

## Related

- [moq-dev/moq#14343](https://github.com/moq-dev/moq/issues/14343) - upstream `@moq/room` `Local` support for `onDemand: "all"` and high-res/60fps screen-share renditions
- [Per-peer tile volume and local mute controls](/quest/m2/per-peer-volume-and-mute.md)
- [Adopt upstream @moq/room and @moq/watch hooks to drop shadow wrappers](/quest/m2/adopt-moq-room-audio-hooks.md)
- [Fix mobile Safari/touch regressions and enable QMux live datagrams](/quest/m2/mobile-safari-and-qmux-polish.md)
