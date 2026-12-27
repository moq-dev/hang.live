# [XS] Try and promote hang.live

## Goal

The maintainer has tried hang.live on real devices with a friend and decided
whether and how to announce it.

## Plan

- ✅ Fold [#219](https://github.com/moq-dev/hang.live/issues/219) and
  [#242](https://github.com/moq-dev/hang.live/issues/242) into one `m2`
  try-and-promote quest, keeping `try-byo-publisher` and `network-xray-promote`
  separate (rejected: consolidate all four and delete the two existing quests;
  keep separate quests; close).
- ✅ 2026-12-27 (delegated by maintainer): narrow this quest to hang.live itself
  and move `#242` to [Drop the embedded MoQ Boy game](/quest/m2/drop-embedded-moq-boy.md)
  (rejected: keeping the phone-gamepad QA checklist after deciding to drop the
  embedded MoQ Boy game).
- Everything else is already deployed live on `https://hang.live`: the rebuilt site
  ([#213](https://github.com/moq-dev/hang.live/pull/213)), the MoQ demo listing
  ([moq-dev/moq#13404](https://github.com/moq-dev/moq/pull/13404)), and the
  screen-share owner label fix ([#243](https://github.com/moq-dev/hang.live/pull/243)).
- Remaining live checks before deciding whether and how to share and announce:
  - Join a room on `https://hang.live` with a friend using real cameras across
    desktop Safari, Android, and a mobile network.
  - Open a room on a real phone and verify landscape rotation, the on-screen
    chat keyboard, and switching to another app and back.

## Required

- [Drop the embedded MoQ Boy game](/quest/m2/drop-embedded-moq-boy.md) - deploy production without MoQ Boy before trying and announcing hang.live

## Waiting

- Maintainer (PC): try `https://hang.live` with real cameras and a friend
  (desktop Safari, Android, mobile network) and test on a real phone (landscape
  rotation, on-screen chat keyboard, switching to another app and back), then
  decide whether and how to announce hang.live. An agent cannot use real cameras
  or physical phones, judge whether the experience is ready to share, or publish
  the announcement.
- moq-dev/moq.dev: update outdated hang.live copy ("markdown chat, dank memes"
  at `src/pages/demo.mdx:44` and `src/pages/index.astro:45`) tracked in
  [moq-dev/moq.dev#375](https://github.com/moq-dev/moq.dev/issues/375) before
  announcing hang.live. Check: that issue is closed and `https://moq.dev` no
  longer shows the old copy.

## Closes

- [#219](https://github.com/moq-dev/hang.live/issues/219)

## Related

- [Try and promote streaming from OBS and the CLI](/quest/m2/try-byo-publisher.md) - separate feature try-and-promote quest
- [Try and promote the Network X-Ray HUD](/quest/m2/network-xray-promote.md) - separate feature try-and-promote quest
