# [L] Audit the code

## Goal

All code in `app/` (scripts, recipes, flags, config keys, and routes included; `moq/`, dependencies, and generated files excluded) earns its complexity: delete dead private code, collapse overbuilt and duplicated code, drop lint suppressions that are no longer needed, and turn comments that excuse confusing code into refactors. Public API, flag, route, or feature changes are follow-ups. Record intentionally kept items below for the next run. When done, keep this quest: update the baseline in `## Plan`, move it into the next milestone's folder (`quest mv`), point `## Required` at the milestone just finished, and set a new `## Scheduled` date.

## Plan

Baseline from the m1 run (2026-11-25): about 18k lines of TypeScript in `api/` and `app/`; `moq/` is upstream and out of scope.
`just check` runs `fallow dead-code` (moq's dead-code tool), so unused files, exports, and types already fail the gate; `.fallowrc.jsonc` turns off unused class members, so grep those by hand.

Check first:

- Unused class members, which fallow over-reports through context objects: grep each method name (the m1 run found dead `Bounds`, `Badge`, and `TTS` methods this way).
- Props and signals that are always passed the same value or never read, in `app/src/room/` (`broadcast.ts`, `fake.ts`, `local.ts`, `watch.ts` share a structural `BroadcastSource` union whose placeholder fields hide dead branches in `debug.ts`).
- Local copies of `@moq/room` and other `@moq/*` exports (the m1 run moved `metadata.ts` onto `@moq/room`'s `TRACK`, `PRIORITY`, and `HangCatalog`).

Kept on purpose, so skip them:

- `Settings.captions` and the commented-out `ClosedCaptions` in `app/src/controls.tsx`: [live captions](/quest/m2/live-captions.md) replaces both with a default-off key and re-enables the toggle.
- The `noStaticElementInteractions` suppression in `app/src/components/tooltip.tsx`: the wrapper only observes its child's focus and hover.

### Test coverage

Carried over from the removed `tests` audit.

Baseline from the m1 run (2026-11-25), measured with `bun test --coverage`
over each CI suite, nothing committed:

- `api` (`bun test --coverage test`): 41 tests. `account.ts` 92%,
  `auth.ts` 97%, `avatar.ts` 97%, `oauth.ts` 94%, `storage.ts` 96%,
  `room.ts` 84% (the join route itself, owned then by `room-token-identity`).
  The test harness builds its context and routes by hand, so `index.ts`,
  `context.ts`, `health.ts`, and CORS in `rpc.ts` load in no suite.
- `app` (the `test` script's flags plus `--coverage`): 57 tests. The pure
  modules (`capture`, `speaker`, `room/peers`, `room/physics`,
  `room/sanitize`, `room/preview`) sit at 100% and `room/metadata` at 98%.
  Nothing loads `room/space.ts`, the WebGL renderers, `room/watch.ts`,
  `room/video.ts`, `room/audio.ts`, `room/chat.ts`, or the page components
  besides `home` and `settings`; only `test/media.browser.ts` reaches capture
  and decode, in Chromium against a local relay.

Leave `moq/` alone: its suites are upstream's, and coverage reports list its
files only because the app imports them.

Check first: whether the Space gesture and room-page browser quests from the
m1 run landed and closed those gaps, then the fixes merged since 2026-11-25.

## Role

- advice

## Required

- [m1](/quest/m1/README.md)

## Scheduled

- 2026-12-02 - one week after the m1 run
