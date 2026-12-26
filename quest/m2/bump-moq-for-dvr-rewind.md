# [S] Bump moq/ submodule for browser A/V sync and archive rewind

## Goal

Update the pinned `moq/` submodule and `flake.nix` `inputs.moq.url` to a published upstream `moq-dev/moq` commit carrying browser A/V sync fixes ([moq-dev/moq#13878](https://github.com/moq-dev/moq/pull/13878)), `Watch.Player` live-to-archive `Rewind` / wall-clock `seek(Duration | Wall)` ([moq-dev/moq#13386](https://github.com/moq-dev/moq/pull/13386)), and audio-graph error reporting ([moq-dev/moq#14089](https://github.com/moq-dev/moq/pull/14089)), refreshing `bun.lock` and decoder assets with `just ci` green.

Non-goals: wiring DVR, clip, or town-hall UI features in Hang (tracked in separate quests); waiting for [moq-dev/moq#13843](https://github.com/moq-dev/moq/issues/13843), [moq-dev/moq#13844](https://github.com/moq-dev/moq/issues/13844), or [moq-dev/moq#14361](https://github.com/moq-dev/moq/issues/14361) if they have not yet merged at the pinned commit.

## Plan

Decided 2026-12-26 (maintainer, `/quest-plan`):
- ✅ Keep the `moq/` pin bump as its own quest rather than bundling a 500+-commit submodule upgrade into feature PRs, and do not gate `room-time-travel-dvr.md` or `instant-relay-cache-clips.md` on it since pinned `d2118f7454` already exposes `Watch.Player.seek(Duration)` and `Track.Range` (rejected: bundling the pin bump inside feature PRs; waiting for `moq` `0.23` before bumping).

Implementation guidance:
- Follow `CONTRIBUTING.md`'s **MoQ updates** steps: advance both the `moq/` gitlink and `inputs.moq.url` in `flake.nix` to the same published `moq-dev/moq` `main` commit (`0a97e9936f` or newer).
- Run `nix flake lock`, refresh workspace dependencies with `bun install`, and rebuild `@moq/libav` decoder assets (`just install`).
- Check `moq/js/*/MIGRATE.md` for any API migrations since `d2118f7454` and update `app/src/` and `app/worker/` call sites to stay strictly on public `@moq/*` declarations (`scripts/check-public-types.ts`).
- Run `just ci` (including `app/test/media.browser.ts` against the updated Nix `moq-relay`) and confirm `just build` succeeds cleanly.
- If the pinned commit also includes [moq-dev/moq#13843](https://github.com/moq-dev/moq/issues/13843), [moq-dev/moq#13844](https://github.com/moq-dev/moq/issues/13844), or [moq-dev/moq#14361](https://github.com/moq-dev/moq/issues/14361), note that their downstream adoption quests are ready to clear.

## Related

- [Instant -30s room time-travel (live-to-DVR scrub)](/quest/m2/room-time-travel-dvr.md)
- [Instant local -15s clips from the MoQ relay cache](/quest/m2/instant-relay-cache-clips.md)
- [Adopt upstream @moq/room and @moq/watch hooks to drop shadow wrappers](/quest/m2/adopt-moq-room-audio-hooks.md)
- [Adopt upstream @moq/watch player state and quality in the Inspect MoQ HUD](/quest/m2/adopt-moq-ui-health-hud.md)
