# [M] Audit dependencies

## Goal

Direct dependencies (package manifests, flake inputs, toolchains, CI actions, pins) are current, healthy, and worth their weight: review releases since the baseline for useful features, used deprecations, and removable workarounds; flag unmaintained upstreams; list held-back majors and what blocks them; drop dead weight. Non-trivial upgrades and replacements are follow-ups. Record the cutoff date below for the next run. When done, keep this quest: update the baseline in `## Plan`, move it into the next milestone's folder (`quest mv`), point `## Required` at the milestone just finished, and set a new `## Scheduled` date.

## Plan

- Baseline: the previous run covered releases through 2026-12-23; review only releases after it.
- Out of scope: the `moq/` submodule and the `moq` flake input track `moq-dev/moq` and move only with a MoQ update (see `CONTRIBUTING.md`), so review their pin, not their dependencies.
  Advisories that reach Hang only through `moq/js/*` tooling, such as `typedoc`'s `minimatch` and `brace-expansion`, belong upstream.
- Check first:
  - `bun audit --prod` for advisories in runtime dependencies.
  - `playwright` stays pinned to the Nix shell's `playwright-driver` version; move it only with the nixpkgs pin.
  - Solid 2 (`solid-js` 2, `@solidjs/web` 2, `@solidjs/router` 2, `@solidjs/vite-plugin` 3, `@solidjs/babel-plugin` 2) and Babel 8 are no longer blocked on upstream plugins and are tracked in [moq-dev/hang.live#231](https://github.com/moq-dev/hang.live/issues/231).
  - Watch `DeterminateSystems/nix-installer-action` for removal of `determinate: false` (upstream Nix is now marked unsupported upstream).
- `just check` runs `fallow dead-code`, so unused dependencies fail the gate; it misses `@types/*` packages whose runtime package is gone, binaries nothing runs, and entries listed in `.fallowrc.jsonc`'s `ignoreDependencies`, so check those by hand.

## Role

- advice

## Required

- [m2](/quest/m2/README.md) - the audit runs once per milestone

## Scheduled

- 2026-12-30 - one week after the previous run, so a fast milestone does not rerun it at once
