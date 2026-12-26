# [S] Split local tile z-order out of Broadcast.position

## Goal

Move strictly local tile stacking order (`z`) onto its own `Broadcast.z: Signal<number>` instead of bundling it inside `Broadcast.position`, eliminating spurious room-wide `Space.ordered` re-sorts and overlay `zIndex` updates on every mousemove drag pixel, zoom step, and incoming peer drag datagram, and dropping the dead wire `z` field from `Metadata.Position` along with manual `z: prev.z` preservation workarounds.

Non-goals: rewriting `Gesture` modes, `Broadcast.visible` / `#rip` teardown, or remote peer drag/confirm/rollback placement logic (kept intact per [audit-code.md](/quest/m3/audit-code.md)), or changing WebGL shaders and physics constants.

## Plan

Decided 2026-12-26 (structural simplification audit):
- ✅ Extract `Broadcast.z: Signal<number>` from `Broadcast.position` (`{ x, y, s }`) and drop the unused `z?: number` field from `Metadata.Position` (rejected: keeping `z` inside `Broadcast.position` with a selector wrapper in `Space`, which still forces every placement writer in `gesture.ts`, `space.ts`, `peers.ts`, and `cabinet.ts` to defensively preserve `z: prev.z` and keeps sending an ignored `z` field on the wire). Mixed-version safety: `PositionSchema` (`app/src/room/metadata.ts:90-95`) already strips `z` on ingress in all deployed builds (covered by `app/src/room/metadata.test.ts:195-209`), so omitting `z` on egress is strictly compatible with open tabs.

Implementation guidance:
- **Separate `z` from `Position` (`app/src/room/metadata.ts`, `app/src/room/broadcast.ts`, `app/src/room/gl/shader.ts`)**:
  - Remove `z?: number` from `Metadata.Position` (`app/src/room/metadata.ts:41-47`) and narrow `Broadcast`'s `Position` type (`app/src/room/broadcast.ts:20-25`) to `{ x: number; y: number; s: number }`.
  - Add `z = new Signal(0)` on `Broadcast`, and update `Broadcast.overlay`'s stacking effect (`app/src/room/broadcast.ts:195-197`) to subscribe to `effect.get(this.z)` instead of `effect.get(this.position).z`.
  - Read `broadcast.z.peek()` in `TileShader.begin` (`app/src/room/gl/shader.ts:53`).
- **Update stacking and z-sorting (`app/src/room/gesture.ts`, `app/src/room/space.ts`)**:
  - Add `z: Signal<number>` to `Gesture.Tile` (`app/src/room/gesture.ts:8-19`), change `Stack.push` and `Stack.raise` (`app/src/room/gesture.ts:44-56`) to operate on `Signal<number>` (`tile.z`), update `down`, `wheel`, and `#pinchStart` to call `this.#props.stack.raise(tile.z)`, and drop `, z: prev.z` from `Gesture.revoke` (`app/src/room/gesture.ts:273`).
  - In `Space.add` (`app/src/room/space.ts:262, 275-290, 298, 306`), pass `broadcast.z` to `this.#stack.push(...)`, subscribe the z-sort effect to `effect.get(broadcast.z)`, and sort `this.ordered` by `a.z.peek() - b.z.peek()`. Dragging, zooming, and incoming peer drag datagrams now update `broadcast.position` without triggering `this.ordered`, `Space.#runScale`, every remote tile's `#addressed` computed, `StreamButton` `Details`, or any overlay's `zIndex`.
- **Tests**: Update existing `Position` fixtures in `app/src/room/gesture.test.ts`, `app/src/room/cabinet.test.ts`, and `app/src/room/peers.test.ts` to omit `z` (keeping `metadata.test.ts`'s test that raw untrusted JSON with `z: 1e9` is stripped and verifying `tile.z` is untouched across `Gesture.revoke` and `Cabinet` placement), and add a deterministic unit test in `app/src/room/space.test.ts` asserting that dragging or zooming a tile does not fire `Space.ordered` notifications while raising a tile's `z` re-sorts `Space.ordered` as expected.

## Related

- [Audit the code](/quest/m3/audit-code.md)
