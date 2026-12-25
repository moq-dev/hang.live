# [XS] Try and promote hang.live and the lone-visitor game

## Goal

The maintainer has tried hang.live (including the opt-in lone-visitor MoQ Boy
game) on real devices with a friend and decided whether and how to announce it.

## Plan

- ✅ Fold [#219](https://github.com/moq-dev/hang.live/issues/219) and
  [#242](https://github.com/moq-dev/hang.live/issues/242) into one `m2`
  try-and-promote quest, keeping `try-byo-publisher` and `network-xray-promote`
  separate (rejected: consolidate all four and delete the two existing quests;
  keep separate quests; close).
- Everything is already deployed live on `https://hang.live`: the rebuilt site
  ([#213](https://github.com/moq-dev/hang.live/pull/213)), the MoQ demo listing
  ([moq-dev/moq#13404](https://github.com/moq-dev/moq/pull/13404)), the opt-in
  lone-visitor MoQ Boy game
  ([#238](https://github.com/moq-dev/hang.live/pull/238) and
  [#244](https://github.com/moq-dev/hang.live/pull/244)), and the screen-share
  owner label fix ([#243](https://github.com/moq-dev/hang.live/pull/243)).
- Remaining live checks before deciding whether and how to share and announce:
  - Join a room on `https://hang.live` with a friend using real cameras across
    desktop Safari, Android, and a mobile network (Firefox and an iPhone
    already ran the game in
    [#238](https://github.com/moq-dev/hang.live/pull/238)).
  - Open a room alone on a real phone, opt into the MoQ Boy game, and test
    landscape rotation, the on-screen chat keyboard, and switching to another
    app and back.

## Waiting

- Maintainer (PC): try `https://hang.live` with real cameras and a friend
  (desktop Safari, Android, mobile network) and test the opt-in lone-visitor
  game on a real phone (landscape rotation, on-screen chat keyboard, switching
  to another app and back), then decide whether and how to announce hang.live
  and the game. An agent cannot use real cameras or physical phones, judge
  whether the experience is ready to share, or publish the announcement.
- moq-dev/moq.dev: update outdated hang.live copy ("markdown chat, dank memes"
  at `src/pages/demo.mdx:44` and `src/pages/index.astro:45`) tracked in
  [moq-dev/moq.dev#375](https://github.com/moq-dev/moq.dev/issues/375) before
  announcing hang.live. Check: that issue is closed and `https://moq.dev` no
  longer shows the old copy.

## Closes

- [#219](https://github.com/moq-dev/hang.live/issues/219)
- [#242](https://github.com/moq-dev/hang.live/issues/242)

## Related

- [Try and promote streaming from OBS and the CLI](/quest/m2/try-byo-publisher.md) - separate feature try-and-promote quest
- [Try and promote the Network X-Ray HUD](/quest/m2/network-xray-promote.md) - separate feature try-and-promote quest
