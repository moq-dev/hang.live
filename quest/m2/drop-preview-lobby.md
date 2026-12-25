# [M] Drop the pre-join preview lobby

## Goal

Opening any `/@room` URL enters the room directly with camera and microphone always starting off until explicitly enabled, eliminating the separate pre-join `Preview` screen, its second WebGL2 context (`LocalPreview`), the unmuted background `PreviewRoom` bug, and the `Local.join` / `Space.profile` mode flags, while prompting visitors to tap for sound whenever browser autoplay holds remote audio.

## Plan

Decided 2026-12-24 (maintainer, `/quest-plan`):
- ✅ Drop the pre-join lobby completely and move display-name / avatar randomization into Settings instead of fixing `PreviewRoom` and `LocalPreview` in place (rejected: keeping the pre-join lobby with a non-WebGL preview and read-only `Roster`).

Implementation guidance:
- Delete `app/src/preview.tsx` (`PreviewRoom`, which currently instantiates `MoqRoom.Room` with unmuted `Watch.Player`s before joining) and `app/src/components/profile.tsx` (`Profile` + `LocalPreview`, which opened a second WebGL2 `Canvas` + `Space`).
- Never auto-publish camera or microphone on room entry: stop persisting `settings.camera.enabled` and `settings.microphone.enabled` in `localStorage` (`app/src/settings.tsx` — replace with in-memory `new Signal(false)` and clear stale stored keys on load, keeping `camera.device`, `microphone.device`, and `microphone.gain` persisted). Opening a shared `/@room` link announces only the visitor's avatar tile; media capture starts only when the visitor explicitly toggles camera or microphone.
- Surface autoplay-blocked remote audio: without a Join button gesture, browsers that block autoplay hold each watched `Watch.Player`'s `AudioContext` in `"suspended"` state. Observe the public `audio.root.context.state` + `statechange` event across watched tiles (never `@internal` `audio.blocked`) and show a lightweight clickable `"Tap to enable sound"` banner while `Settings.audio.enabled` is true and any remote audio context is suspended, calling `context.resume()` on click.
- Remove `Preview` from `app/src/sup.tsx`: mount `App` once the grant succeeds, and show a lightweight status/error banner with Retry while `join.state` is `pending` or `failed`. Keep `<moq-watch-support prop:show="error" />` and `<moq-publish-support prop:show="error" />` mounted in the room (`"error"` rather than `"warning"`, so Safari and Firefox visitors who work over QMux / `<video>` capture don't see stacked yellow warning banners over the room while truly unsupported browsers still see clear errors).
- Remove the static `Local.join` signal (`app/src/room/local.ts`, `app/src/components/create.tsx`, `app/src/sup.tsx`, `app/src/room/index.ts`, `app/test/{media,room}.tsx`); pass `enabled: true` directly to `RoomLocal` and `Remotes` since `connection.url` stays unset until granted.
- Remove `SpaceProps.profile`, `Gesture`'s `publish: boolean` flag, and `Name.setProfile` (`app/src/room/{space,gesture,name}.ts`).
- Add compact random-avatar and random-name reroll controls (showing the current name and avatar) inside `Modal` in `app/src/settings.tsx` so guests can still change their profile.
- Update `app/test/smoke.ts`: peer B opening `/@room` now enters the room directly and turns its camera on via the room toolbar (no pre-join "Hanging Now (1)" or Join button step).

## Related

- [Simplify controls and drop bespoke UI micro-components](/quest/m2/simplify-controls-ui.md)
- [Drop notification sounds, Git LFS, and redundant SVGs](/quest/m2/drop-sounds-lfs-extra-svgs.md)
- [Ambient connection status pill, in-room reconnect banner, and retry](/quest/m2/connection-status-and-retry.md)
- [Fix mobile Safari/touch regressions and enable QMux live datagrams](/quest/m2/mobile-safari-and-qmux-polish.md)
