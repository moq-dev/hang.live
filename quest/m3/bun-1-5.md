# [S] Adopt Bun 1.5

## Goal

Once the MoQ pin carries Bun 1.5, Hang's manifests, types, and tests run on it,
and Bun's built-in `happy-dom` test environment replaces
`@happy-dom/global-registrator`.

## Plan

- Take Bun 1.5 through the normal MoQ update: keep `flake.nix` following
  `moq/quest` (`nixpkgs.follows = "quest/nixpkgs"`) rather than pinning Bun or
  `quest` independently.
- Bump `packageManager` in root `package.json` and `app/package.json`, and
  `@types/bun` in `app/package.json`, to `1.5.x`.
- Pass `--environment=happy-dom` on `test:app` only in `app/package.json` (do
  not set it globally in `bunfig.toml`, so `test:worker` stays DOM-free),
  replace `@happy-dom/global-registrator` with `happy-dom`, and remove the
  manual `GlobalRegistrator` import and `.register()` call in
  `app/test/setup.ts:2,5`.
- Benchmark `bun check -i --no-script` against current `tsc` 7.1.2
  (`quest.toml`'s `app-check` and `app-test-media`, and `app/package.json`);
  switch only if it measures faster. Keep `typescript` as a dev dependency
  because `scripts/check-public-types.ts` uses `tsc` to emit declarations.
- Run full `just ci` under Bun 1.5 to verify no other 1.5 regressions (`api/`
  was already deleted in [#216](https://github.com/moq-dev/hang.live/pull/216),
  and the un-awaited `.rejects` in `app/src/relay.test.ts:108` was already
  fixed in [#245](https://github.com/moq-dev/hang.live/pull/245)).

## Waiting

- moq-dev/moq: the pinned `moq` flake input carries Bun 1.5+ (`flake.nix` sets
  `quest.follows = "moq/quest"` and `nixpkgs.follows = "quest/nixpkgs"`, so
  Hang does not pin Bun or `quest` independently; blocked upstream on nixpkgs
  Bun 1.5 PRs (`NixOS/nixpkgs#605407` and `NixOS/nixpkgs#605617`) ->
  [kixel-ai/quest#2226](https://github.com/kixel-ai/quest/issues/2226) ->
  `moq-dev/moq`'s `quest/0.24/bun-1-5.md`). Check:
  `nix eval .#devShells.<system>.default` / the dev shell's `bun --version`
  reports `>= 1.5.0` after a MoQ update.

## Closes

- [#201](https://github.com/moq-dev/hang.live/issues/201)
