# [M] Bump moq to 0.22 for the macOS microphone capture fix

## Goal

Bump `moq/` and `inputs.moq.url` to the moq 0.22 release and migrate Hang to its updated `@moq/*` APIs, so macOS microphone capture runs in real time and `just ci` passes on macOS.

## Plan

Decided 2026-12-06 (maintainer, /quest-run triage): ✅ plan in `m0`, size `M` (rejected: `m1`, Close).
Decided 2026-12-06 (maintainer, /quest-run triage): ✅ pin the 0.22 release commit `c17e69b04d0d3e8042b73a255fdff32f2d73ef50` (tag `moq-relay-v0.22.0`; `@moq/hang` 0.22.0 is on npm), which contains [moq-dev/moq#10612](https://github.com/moq-dev/moq/pull/10612) (`61953f46`, capturing to the default audio device on macOS) (rejected: pinning untagged `main`, waiting further).

- Update the `moq/` gitlink and `inputs.moq.url` in `flake.nix` to `c17e69b04d0d3e8042b73a255fdff32f2d73ef50` per `CONTRIBUTING.md` ("MoQ updates", no local submodule patches), then run `nix flake lock` and `bun install`.
- Update root `package.json` `workspaces` and `api/package.json`'s `types` declaration-emit loop (plus `api/tsconfig.json` `paths` if needed) for the 0.22 package layout: remove deleted `moq/js/pattern` ([moq-dev/moq#9800](https://github.com/moq-dev/moq/pull/9800)) and folded `moq/js/loc` ([moq-dev/moq#10683](https://github.com/moq-dev/moq/pull/10683)), add `moq/js/browser` (required by `@moq/publish` and `@moq/watch`), and emit declarations for `@moq/auth`'s 0.22 dependencies (`@moq/clock` and `@moq/net` / `@moq/net/prefix` instead of `@moq/pattern`).
- Migrate `app/` and `api/` against the pinned `moq/` source and `moq/js/*/MIGRATE.md` guides across the breaking JS changes from `28d8eb84` to `c17e69b0` ([moq-dev/moq#9800](https://github.com/moq-dev/moq/pull/9800), [#9921](https://github.com/moq-dev/moq/pull/9921), [#9924](https://github.com/moq-dev/moq/pull/9924), [#9969](https://github.com/moq-dev/moq/pull/9969), [#10413](https://github.com/moq-dev/moq/pull/10413), [#10556](https://github.com/moq-dev/moq/pull/10556), [#10616](https://github.com/moq-dev/moq/pull/10616), [#10682](https://github.com/moq-dev/moq/pull/10682), [#10683](https://github.com/moq-dev/moq/pull/10683), [#10695](https://github.com/moq-dev/moq/pull/10695), [#10716](https://github.com/moq-dev/moq/pull/10716)):
  - Move `@moq/signals/dom` imports (`app/src/room/{chat,cursor,debug,locator,name}.ts`) to `@moq/ui/dom`.
  - Update `@moq/room` imports (`parse`, `broadcastPath`, `consume`, `PRIORITY`, `TRACK`, `HangCatalog`, `TrackRef`, `User`) for the `Metadata` and `Paths` namespaces and removed `TRACK` / `HangCatalog` chat and location entries.
  - Update `*Output` reads to `Getter` and `Broadcast.net` to `Broadcast.out.active`, along with any other `@moq/auth`, `@moq/net`, `@moq/hang`, `@moq/publish`, and `@moq/watch` API changes (`@moq/video` and `@moq/stats` are privatized; `@moq/hang/util` is removed).
- Verify `just ci` passes on Linux and macOS (including `app/test/media.browser.ts` on macOS).

## Closes

- [#143](https://github.com/moq-dev/hang.live/issues/143)

## Related

- [Prepare shared dependencies once per just ci run](/quest/m1/dedupe-just-ci-deps.md) - lists `moq/js/pattern` in `api/package.json`'s `types` loop, which this bump removes
