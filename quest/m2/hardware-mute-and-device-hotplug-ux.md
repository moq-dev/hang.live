# [S] Surface OS/hardware track mutes and fix permission/unplug hotplug traps

## Goal

Ensure visitors immediately know when their OS, laptop privacy shutter, or Bluetooth headset mute button silently mutes their live camera or microphone, show `"Permission was refused."` instead of `"No camera/microphone found"` when permission is denied mid-call, and fall back to the OS default microphone when a previously saved device is unplugged.

Non-goals: iOS/Safari suspended `AudioContext` capture recovery (already planned in [tile-media-recovery-and-errors.md](/quest/m2/tile-media-recovery-and-errors.md)); microphone DSP toggles (`echoCancellation`/`noiseSuppression`/`autoGainControl`); fixing `@moq/publish`'s internal unplug `OverconstrainedError` retry race or exposing encoder `out.error` on `@moq/room` `Local` (tracked upstream in [moq-dev/moq#14078](https://github.com/moq-dev/moq/issues/14078)).

## Plan

Decided 2026-12-26 (hardware & hotplug audit; trimmed to verified user-visible capture bugs):
- ✅ Read `MediaStreamTrack.muted` (`"mute"`/`"unmute"` events) directly from public `webcam.out.source.video` and `microphone.out.source.audio` in Hang's `Local` and `Controls` layer so hardware/OS mutes show an amber warning notice instead of `data-state="live"` with no feedback (rejected: waiting for new `@moq/publish` signals; duplicating `tile-media-recovery-and-errors.md`'s suspended-`AudioContext` detector; adding persisted mic DSP checkboxes).
- ✅ Prioritize explicit permission refusal (`state.kind === "ended" && state.reason === "dismissed"`) ahead of `available()?.length === 0` in `Controls` `Device`, keep the `"Grant {kind} Permission"` branch in the device menu (reachable when the Microphone menu opens without permission), and fall back to `microphone.device.out.default` when a saved `Settings.microphone.device` ID is absent from `out.available` (rejected: deleting the `"Grant Permission"` branch, which blanks the Microphone menu without permission; clearing the saved mic ID from `localStorage` on unplug, which would prevent auto-reselecting it on replug).

Implementation guidance:
- **Hardware/OS track mute indicator (`app/src/room/local.ts`, `app/src/controls.tsx`)**:
  - In `Local` (`app/src/room/local.ts`), add a small local helper extracting the `MediaStreamTrack` from public `Publish.Video.Source` / `Publish.Audio.Source` (`"track" in source ? source.track : "muted" in source ? source : undefined`, without importing internal `normalizeSource` helpers).
  - Derive read-only `Getter<boolean>` fields `cameraMuted` and `microphoneMuted` on `Local` from `this.webcam.out.source?.video` and `this.microphone.out.source?.audio`: initialize from `track.muted`, subscribe to `"mute"` and `"unmute"` via `effect.event`, and reset to `false` whenever no live track is present.
  - In `app/src/controls.tsx`, pass `muted` into `Device` from `Camera` (`solid(props.local.cameraMuted)`) and `Microphone` (`solid(props.local.microphoneMuted)`). While `state() === "live"` and `props.muted` is true, apply amber warning styling (distinct from red `silent` gain=0 and normal live state), expose `data-muted="true"` on the toggle button, and show a compact visible inline status notice (`"Mic muted by device or OS"` / `"Camera blocked by shutter or OS"`) while keeping the toggle and device menu interactive.
- **Permission-revocation precedence (`app/src/controls.tsx:157-167`)**:
  - In `Controls` `Device`, check explicit permission refusal (`source.out.state.kind === "ended" && state.reason === "dismissed"`) *before* `available()?.length === 0` so browsers reporting an empty device inventory after permission denial enter `"failed"` (`"Permission was refused."` with Retry) instead of `"unavailable"` (`"No camera/microphone found"`). Keep `available()?.length === 0` winning for non-refusal errors when no hardware is attached, and keep the `"Grant {kind} Permission"` branch (`app/src/controls.tsx:273-282`) intact for the Microphone menu when `available() === undefined`.
- **Unplugged saved-mic fallback (`app/src/room/local.ts:44-51`)**:
  - Split camera and microphone `device.preferred` wiring into two independent effects so changing one does not re-run the other.
  - In the microphone effect, read `saved = effect.get(Settings.microphone.device)`, `available = effect.get(this.microphone.device.out.available)`, and `fallback = effect.get(this.microphone.device.out.default)`. When `saved` is defined and `available !== undefined` and `!available.some((d) => d.deviceId === saved)`, pass `fallback` into `this.microphone.device.preferred.set(...)` instead of shadowing the OS default with the missing ID (leaving `Settings.microphone.device` intact in `localStorage` so plugging that mic back in re-selects it). When `available === undefined`, keep `saved` until enumeration completes.
- **Tests**: Add deterministic unit tests covering `MediaStreamTrack` `"mute"`/`"unmute"` reactivity and reset-on-stop for both camera and microphone, `Controls` amber/notice state when hardware-muted, `dismissed` taking precedence over `available.length === 0` (while non-refusal error + empty list still shows `"unavailable"`), and unplugged `Settings.microphone.device` falling back to `out.default` when missing from `available` and re-matching when replugged.

## Related

- [Surface silent tile codec/stall failures and actionable capture/hot-swap errors](/quest/m2/tile-media-recovery-and-errors.md)
- [Per-peer tile volume and local mute controls](/quest/m2/per-peer-volume-and-mute.md)
- [moq-dev/moq#14078](https://github.com/moq-dev/moq/issues/14078) - upstream `@moq/publish` unplug `OverconstrainedError` recovery and `Local` encoder error exposure
