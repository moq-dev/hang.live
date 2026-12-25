# [S] Fix mobile Safari/touch regressions and enable QMux live datagrams

## Goal

Remove concrete mobile Safari, touchscreen, and WebSocket-fallback regressions: no uncaught fullscreen crash on iPhone Safari, safe-area-aware mobile toolbars, visible peer names on touch devices, and live cursors/tile dragging over QMux (`qmux-01+`) WebSocket sessions.

## Plan

Decided 2026-12-25 (autonomous `/quest-plan` from UX & resilience audit):
- ✅ Enable live `hang/live.json` datagram subscriptions over QMux WebSocket sessions too (catching unsupported-datagram errors cleanly for `qmux-00` relays) so Safari/iOS and UDP-blocked visitors get live cursors and live tile dragging (rejected: keeping datagrams gated on `connection.transport === "webtransport"`).
- ✅ Fix iOS Safari fullscreen crash, `100dvh` + `safe-area-inset` toolbar collisions, and touch-invisible tile names in one focused cross-browser polish pass (rejected: splitting four tiny fixes into separate PRs).

Implementation guidance:
- **Fullscreen feature guard (`app/src/controls.tsx`, `app/src/room/canvas.ts`)**:
  - Hide `<Fullscreen />` when `!document.fullscreenEnabled || typeof document.documentElement.requestFullscreen !== "function"` (iPhone Safari).
  - Wrap `requestFullscreen()` / `exitFullscreen()` in `Canvas.toggleFullscreen()` (`app/src/room/canvas.ts:189-195`) with `.catch(() => {})` so a rejected fullscreen request never surfaces as an uncaught promise rejection.
- **Mobile viewport & safe-area insets (`app/index.css`, `app/src/layout/app.tsx`, `app/src/controls.tsx`)**:
  - Switch `body` / room container from `100vh` (`min-h-screen`) to `100dvh` (`min-h-dvh`), and add `env(safe-area-inset-bottom)` padding to the fixed bottom toolbars (`app/src/controls.tsx:86, 146, 159`) and `env(safe-area-inset-top)` to the header so controls stay clear of the iOS home indicator and browser chrome.
- **Touch-reachable peer names (`app/src/room/name.ts`, `app/src/room/space.ts`)**:
  - Today tile names render only on mouse hover (`app/src/room/name.ts:74-78`) and touch handlers never set hover (`app/src/room/space.ts:219-250`). On coarse-pointer devices (`window.matchMedia?.("(pointer: coarse)").matches`), keep tile names subtly visible (or reveal the touched tile's name on touch press/drag for a few seconds) so mobile visitors can always tell peers apart.
- **Live datagrams over QMux WebSocket (`app/src/room/watch.ts`, `app/src/room/metadata.ts`)**:
  - Remove the hardcoded `connection.transport === "webtransport"` gate in `WatchBroadcast` (`app/src/room/watch.ts:88-90`) so `consumeExtras` subscribes to `hang/live.json` whenever a connection is live (QMux `qmux-01+` and `moq-relay` both negotiate RFC 9221 datagrams by default).
  - Harden `subscribeLive` (`app/src/room/metadata.ts:433-473`) with a `try/catch` around `consumer.recv()` so a relay/transport without datagrams (e.g., `qmux-00`) silently closes the datagram consumer and degrades to snapshot move-on-release without unhandled rejections or console errors.
- **Non-alarming support banners (`app/src/sup.tsx`)**:
  - If `<moq-watch-support>` / `<moq-publish-support>` are still mounted with `prop:show="warning"`, switch them to `prop:show="error"` so Safari and Firefox visitors who work normally over QMux / `<video>` capture aren't greeted by stacked yellow warning banners.
- **Tests**: Add unit tests for `subscribeLive` unsupported-datagram degradation, `Fullscreen` absent-API guard, and touch name visibility; add a Chromium media test (`app/test/media.browser.ts`) verifying live cursor/drag datagrams over WebSocket fallback (`webtransport: { enabled: false }`).

## Related

- [Drop the pre-join preview lobby](/quest/m2/drop-preview-lobby.md)
- [Simplify controls and drop bespoke UI micro-components](/quest/m2/simplify-controls-ui.md)
- [moq-dev/moq#14078](https://github.com/moq-dev/moq/issues/14078) - upstream fix for Safari `<moq-publish-support>` false-positive `"partial"` summary
