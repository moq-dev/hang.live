# [S] Fix game command timestamps, chat gap blackouts, avatar load races, and render rest cap

## Goal

Eliminate five concrete real-time media, metadata, input, and render-loop state-machine bugs: MoQ Boy command rollovers never throw `TimestampMismatch`, peer chat reception never dies permanently on `DeliveryTimeout` or group aborts, tiles never blank out permanently on cached or broken avatar URLs, right-clicking during a drag never leaves `Cabinet`/`Debug` controls permanently unclickable, and `animate()` never freezes rendering for minutes after laptop sleep, occluded-window throttling, or OS pickers.

## Plan

Decided 2026-12-26 (refined from PR #255 review):
- ✅ Fix these self-contained room media/metadata/render bugs now on today's public `@moq/*` APIs rather than waiting for upstream `0.23` adoptions (rejected: leaving permanent chat blackouts, stuck game buttons, and multi-second render freezes until `adopt-moq-room-audio-hooks.md` lands).
- ✅ Cap `animate()`'s rest wait at `MAX_REST = Clock.Duration.secs(1)` so genuinely slow software repaints up to 1 s still leave the page half its time while pauses without `visibilitychange` (lid-close sleep, occluded-window throttling, OS pickers) never freeze the room for seconds or minutes (rejected: removing the slow-repaint rest entirely, which regresses `#238`'s video decode pacing on software GPUs; leaving `took` uncapped).

Implementation guidance:
- **Monotonic command track timestamps (`app/src/room/game.ts`, `app/src/room/metadata.ts`)**:
  - `Game.#runButtons` (`app/src/room/game.ts:151-159`) creates `"command"` with `Timescale.MILLI` and writes `commands.update({ type: "buttons", buttons }, Moq.Time.Timestamp.now())` without `track.atOrAfter(...)`. When `Json.Snapshot.Producer` rolls a snapshot group (`MAX_DELTA_FRAMES = 256` in `moq/js/json/src/snapshot/encoder.ts`, or on resync) within the same millisecond tick (including Firefox/Safari 1–2 ms clamped timers), `track.appendGroup` throws `TimestampMismatch`, dropping the button transition and leaving a button stuck pressed.
  - Stamp writes with `track.atOrAfter(Moq.Time.Timestamp.now())`, and replace the deprecated `Json.next(track, ...)` call in `serveSnapshot` (`app/src/room/metadata.ts:299`) with `track.atOrAfter(...)`.
- **Survive group-level errors and close groups in `subscribeMessages` (`app/src/room/metadata.ts`)**:
  - `subscribeMessages` (`app/src/room/metadata.ts:536-580`) only treats the 6 `StreamCode` entries in `WINDOW_GAPS` as recoverable group errors, omitting `StreamCode.DeliveryTimeout` and non-`Stream` group errors (`Dropped`). Under congestion, a single timed-out chat group throws out of `effect.spawn` and permanently terminates chat reception for that peer until reconnect.
  - Match `Json.Window.Consumer.#read` (`moq/js/json/src/window/consumer.ts`): close `group` in a `finally` block around each group's frame loop and treat any error from `group.readFrame()` as a group gap (continuing to `ordered.nextGroup()`, since only `ordered.nextGroup()` reports fatal track termination; still propagate decode/schema errors from `codec.decode` / `decoder.next`).
- **Fix `Video.#runAvatar` listener order and broken-URL fallback (`app/src/room/video.ts`)**:
  - In `Video.#runAvatar` (`app/src/room/video.ts:100-141`), register `"load"` and `"error"` handlers *before* assigning `newAvatar.src = avatar` (avoiding missed synchronous/cached loads), update `this.#avatar = avatar` only inside `"load"` (never latching a broken URL before it loads), and on `"error"` fall back first to `this.#avatar` (if set and distinct from the failed URL) and then to a distinct bundled `randomAvatar()` if the saved avatar also fails (bounded so it never loops), ensuring neither broken same-origin URLs nor a stale saved avatar after WebGL context restore can leave a tile permanently blank.
- **Restore `Cabinet` and `Debug` `pointerEvents` on `contextmenu` (`app/src/room/cabinet.ts`, `app/src/room/debug.ts`)**:
  - Both `Cabinet.#corner` (`app/src/room/cabinet.ts:170-175`) and `Debug.#health` (`app/src/room/debug.ts:233-239`) set `pointerEvents = "none"` on `window` `mousedown` and restore it only on `window` `mouseup`. Opening a context menu while a mouse button is held can swallow `mouseup` and leave the controls permanently unclickable until another click inside the window. Restore `pointerEvents = ""` on `window` `contextmenu` as well.
- **Cap `animate()` stall-rest duration (`app/src/room/animate.ts`)**:
  - In `animate()` (`app/src/room/animate.ts:28-32`), after any slow frame (`> 16.67 ms`, such as shader compilation or WebGL context restore), `slow` becomes `true` so the next frame runs with `rest = true` and schedules `effect.timer(next, took)` with no cap on `took`.
  - When a laptop lid closes (which does not change `document.visibilityState`), an occluded window throttles timers, or a native screen-share/permission picker delays the 1 ms measurement timer, `took` measures the entire pause and freezes rendering, physics, and cursor streaming for the full duration.
  - Cap the rest interval at `MAX_REST = Clock.Duration.secs(1)` (`took.min(MAX_REST)`).
- **Tests**: Add deterministic unit tests (`Manual` clock from `@moq/clock/test`) covering rapid same-millisecond `Game` button rollovers past 256 transitions, `subscribeMessages` surviving `StreamCode.DeliveryTimeout` and `Dropped` group aborts, `Video.#runAvatar` handling cached loads and falling back to a distinct bundled avatar when both the new and previously saved avatars fail (including across WebGL context restoration), `Cabinet`/`Debug` restoring `pointerEvents` on `contextmenu`, and `animate()` capping rest after a 60-second pause between `render` and the measurement timer.

## Related

- [Fix departing-tile teardown, gesture retention, and Room.close() lifecycle races](/quest/m2/space-tile-teardown-and-gesture-races.md)
- [Surface silent tile codec/stall failures and actionable capture/hot-swap errors](/quest/m2/tile-media-recovery-and-errors.md)
- [Adopt upstream @moq/room and @moq/watch hooks to drop shadow wrappers](/quest/m2/adopt-moq-room-audio-hooks.md)
- [Drop notification sounds, Git LFS, and redundant SVGs](/quest/m2/drop-sounds-lfs-extra-svgs.md)
