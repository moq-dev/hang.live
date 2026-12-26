# [S] Fix high-DPI render scale default and hold Screen Wake Lock during active calls

## Goal

Fix the broken default WebGL pixel ratio on 1.5× laptops and 3× phones (where `Settings.render.scale` eagerly saves raw `window.devicePixelRatio` on first load, leaving no Pixel Ratio button selected in Settings and rendering 9× pixels on flagship phones) and hold a Screen Wake Lock during active calls so mobile screens do not auto-lock and drop live sessions.

Non-goals: changing WebGL MSAA or `powerPreference`, pacing `requestAnimationFrame`, adding `prefers-reduced-motion` idle skipping, culling off-screen tiles, or unifying per-tile `AudioContext`s (tracked upstream in [moq-dev/moq#14139](https://github.com/moq-dev/moq/issues/14139)).

## Plan

Decided 2026-12-26 (mobile resilience audit; trimmed to verified user-visible mobile failures and settled concretely):
- ✅ Compute the automatic `Settings.render.scale` default as the largest power-of-two in `pixelRatioOptions(dpr)` not exceeding `Math.min(dpr, coarsePointer ? 1 : 2)` (`1x` on coarse-pointer mobile devices, `1x` on 1.5× laptops, `2x` on 2×/3× desktops), persist only explicit user picks under a fresh key (`settings.render.pixelRatio`) while removing legacy auto-written `settings.render.scale`, and keep every power-of-two ratio up to `devicePixelRatio` selectable in Settings (rejected: keeping raw `window.devicePixelRatio` eagerly saved on first load, which leaves 1.5×/3× devices with no highlighted Settings button and 9× mobile fill rate; capping mobile at `2x`, which still burns 4× mobile fill rate; dynamic frame-time auto-scaling, which adds complexity without evidence).
- ✅ Acquire `navigator.wakeLock?.request("screen")` while the room tab is visible and has active media (local capture, any remote participant, or MoQ Boy), releasing cleanly on idle, hide, or `Room.close()` and ignoring `NotAllowedError` (rejected: leaving mobile screens to auto-lock mid-call).

Implementation guidance:
- **Fix `Settings.render.scale` default, button alignment, and migration (`app/src/settings.tsx:12-33, 77-80, 101-104`)**:
  - Extract pure helpers `pixelRatioOptions(dpr: number): number[]` (`[0.5]` plus powers of two `1, 2, ... <= dpr`) and `defaultScale(dpr: number, coarse: boolean): number` (largest option in `pixelRatioOptions(dpr)` not exceeding `Math.min(dpr, coarse ? 1 : 2)`, falling back to `0.5` if `dpr < 1`).
  - On module load, remove legacy auto-written `localStorage.removeItem("settings.render.scale")` alongside the existing migrations (`app/src/settings.tsx:24-33`), because `persisted()`'s eager `effect.watch` already stored raw `devicePixelRatio` (`3` on 3× phones, `2` on 2× phones, `1.5` on 1.5× laptops) for returning visitors who never explicitly chose a ratio.
  - Load explicit user picks from `"settings.render.pixelRatio"`, accepting the stored float only when `pixelRatioOptions(window.devicePixelRatio).includes(parsed)` (otherwise falling back to `defaultScale(window.devicePixelRatio, window.matchMedia?.("(pointer: coarse)").matches ?? false)`).
  - Persist `"settings.render.pixelRatio"` via `effect.cleanup(scale.subscribe(...))` (fires only on subsequent `.set()` calls from `Modal`, never on initial load), keeping automatic defaults dynamic across display/app updates while remembering explicit choices. Because `Broadcast.#runTarget` (`app/src/room/broadcast.ts:162-171`) reads `Settings.render.scale` into `targetPixels()`, fixing the default also eliminates 9× mobile ABR pixel inflation automatically.
  - Reuse `pixelRatioOptions(window.devicePixelRatio)` in `Modal` (`app/src/settings.tsx:101-104`) so the active scale always highlights a matching button.
- **Screen Wake Lock during active calls (`app/src/room/wakelock.ts`, `app/src/room/index.ts`)**:
  - Add a small `WakeLock` helper feature-detecting `navigator.wakeLock?.request`: accept `active: Getter<boolean>` (wired in `Room` from `this.space.canvas.visible` AND whether any of `local.webcam.out.source`, `local.microphone.out.source`, `local.screen.out.source`, `remotes.names.size > 0`, or a `game`-role tile in `space.ordered` is live).
  - Inside an `Effect`, when `active` is true, spawn `navigator.wakeLock.request("screen")`: if `effect.abort.aborted` before the promise resolves, immediately `void sentinel.release().catch(() => {})` so late-resolving sentinels never leak; otherwise release it in `effect.cleanup`. Re-run cleanly when `canvas.visible` transitions back to `true` (browsers automatically release wake locks on hide), and catch/ignore `NotAllowedError` or unsupported rejections (low-battery mode or document policy).
- **Tests**: Add deterministic unit tests in `app/src/settings.test.ts` and `app/src/room/wakelock.test.ts` covering:
  - `pixelRatioOptions` and `defaultScale` across `dpr` = `1`, `1.5`, `2`, `3` on coarse vs fine pointers (verifying the default is always in `pixelRatioOptions`).
  - Legacy `settings.render.scale` removal on load, no eager write to `settings.render.pixelRatio` until explicitly set, persistence of explicit picks, and fallback when a stored pick is not in `pixelRatioOptions`.
  - `WakeLock` acquiring on visible + active media, releasing on hide/idle/`close()`, releasing a late-resolving sentinel when aborted in flight, re-acquiring on visibility return, and tolerating missing `navigator.wakeLock` or `NotAllowedError`.

## Related

- [Fix mobile Safari/touch regressions and enable QMux live datagrams](/quest/m2/mobile-safari-and-qmux-polish.md)
- [moq-dev/moq#14139](https://github.com/moq-dev/moq/issues/14139) - upstream shared playback `AudioContext` mixer
