# [L] Audit the code

## Goal

All code in `app/` (scripts, recipes, flags, config keys, and routes included; `moq/`, dependencies, and generated files excluded) earns its complexity: delete dead private code, collapse overbuilt and duplicated code, drop lint suppressions that are no longer needed, and turn comments that excuse confusing code into refactors. Public API, flag, route, or feature changes are follow-ups. Record intentionally kept items below for the next run. When done, keep this quest: update the baseline in `## Plan`, move it into the next milestone's folder (`quest mv`), point `## Required` at the milestone just finished, and set a new `## Scheduled` date.

## Plan

Baseline from the m2 run (2026-12-23): about 12.1k lines of TypeScript across `app/` and `scripts/` (~8.7k non-test source in `app/src/` and `app/worker/`, ~2.2k unit tests, ~1.1k browser/smoke harness and scripts); `moq/` is upstream and out of scope.
`just check` runs `fallow dead-code`, so unused files, exports, and types already fail the gate; `.fallowrc.jsonc` keeps `unused-class-members` off because methods called on values read from signals (`Signal.peek()`, `effect.get()`) false-positive without type-aware analysis, so grep class members by hand.

Check first:

- Unused class members: grep each method name (the m2 run found dead `Badge.increment`/`decrement` and `Local.name`/`avatar` this way).
- Leftover cleanups in files that parallel m2 quests owned during the 2026-12-23 run (`app/src/controls.tsx`, `app/src/settings.tsx`, `app/src/sup.tsx`, `app/src/room/index.ts`): unused `room` props on `Camera` and `Screen` in `controls.tsx` and `Preview` in `sup.tsx`, duplicate device-list picker markup between `Microphone` and `Camera` in `controls.tsx`, redundant `core.chatting.set(true)` and split typing effects in `controls.tsx`'s `Chat`, stale comments (`// Reposition on show` in `controls.tsx`, `// name: props.room,` in `sup.tsx`).
- Remaining local copies of `@moq/*` primitives once [adopt-moq-frame-api](/quest/m2/adopt-moq-frame-api.md) lands (`watch.ts`, `local.ts`).

Kept on purpose, so skip them:

- The custom WebGL scene, and moving each other's tiles with its request, confirm, and rollback protocol (maintainer, 2026-12-23).
- Hang's own live-state repeat and expiry and chat reader in `app/src/room/metadata.ts`: upstream left the first in Hang, and the maintainer chose on 2026-12-23 to keep the second rather than wait for `@moq/json`.
- `Settings.captions`, `supportsWebGPU()`, and the commented-out `ClosedCaptions` in `app/src/controls.tsx`: [live captions](/quest/m2/live-captions.md) replaces them with a default-off key and re-enables the toggle.
- The `noStaticElementInteractions` suppression in `app/src/components/tooltip.tsx`: the wrapper only observes its child's focus and hover.
- The `noControlCharactersInRegex` suppression in `app/src/stream.ts`: matching control characters is the point of `pasteable()`.
- `Sound.load` kept public in `app/src/room/sound.ts`: `app/test/room.tsx` stubs `Sound.prototype.load` so the WebGL browser test runs without Git LFS audio files.
- `app/worker/room.ts` signs tokens directly with `@moq/auth` instead of importing `@moq/room`'s `claims` helper, keeping browser media packages out of the Worker bundle.

### Test coverage

Carried over from the removed `tests` audit.

Baseline from the m2 run (2026-12-23), measured with `bun test --coverage`
over each unit suite, nothing committed:

- `app/worker` (`bun test --coverage app/worker`): 11 tests. `app/worker/room.ts`
  100%, `app/src/protocol.ts` 100%; `app/worker/index.ts` is a 12-line
  pass-through to `Room.route` and `env.ASSETS.fetch`.
- `app/src` (`bun test --cwd app --coverage src --isolate --conditions=browser --preload ./test/setup.ts`):
  108 tests across 18 files. At 100%: `capture`, `components/badge`, `join`,
  `random`, `relay`, `room/peers`, `room/physics`, `room/presence`, `speaker`,
  `stream`. High coverage: `room/metadata` 98%, `room/geometry` 96%,
  `room/gesture` 94%, `room/sanitize` 80%, `room/sound` 66%, `settings` 63%.
  Pure helpers tested while DOM/WebAudio/canvas wrappers stay uncovered in unit
  tests: `room/name` 24%, `room/audio` 15%, `room/chat` 13%, `util/solid` 9%.
- `app/test/media.browser.ts`: 6 tests in Chromium against a local relay,
  covering capture/encode/decode recovery, two-peer WebGL room tile rendering
  and lost-context recovery (`test/room.html`), the no-WebGL2 fallback page,
  and the one-time mid-deploy reload guard.

Leave `moq/` alone: its suites are upstream's, and coverage reports list its
files only because the app imports them.

Check first: coverage of any m2 showcase features (`live-captions`, `network-xray`,
`external-rate-cap`) and fixes merged since 2026-12-23.

## Role

- advice

## Required

- [m2](/quest/m2/README.md) - m2 showcase and SDK adoption work lands first

## Scheduled

- 2026-12-30 - one week after the m2 run
