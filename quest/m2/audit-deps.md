# [M] Audit dependencies

## Goal

Direct dependencies (package manifests, flake inputs, toolchains, CI actions, pins) are current, healthy, and worth their weight: review releases since the baseline for useful features, used deprecations, and removable workarounds; flag unmaintained upstreams; list held-back majors and what blocks them; drop dead weight. Non-trivial upgrades and replacements are follow-ups. Record the cutoff date below for the next run. When done, keep this quest: update the baseline in `## Plan`, move it into the next milestone's folder (`quest mv`), point `## Required` at the milestone just finished, and set a new `## Scheduled` date.

## Plan

- Baseline: the first run covered releases through 2026-11-25; review only releases after it.
- Out of scope: the `moq/` submodule and the `moq` flake input track `moq-dev/moq` and move only with a MoQ update (see `CONTRIBUTING.md`), so review their pin, not their dependencies.
  Advisories that reach Hang only through `moq/js/*` tooling, such as `typedoc`'s `minimatch`, belong upstream.
- Check first:
  - `bun audit --prod` for advisories in runtime dependencies (such as the API's `hono`).
  - `playwright` stays pinned to the Nix shell's `playwright-driver` version; move it only with the nixpkgs pin.
  - `solid-js` 2 and `@solidjs/router` 2 wait on `vite-plugin-solid` and `babel-preset-solid` supporting Solid 2; Babel 8 waits on `babel-preset-solid` accepting `@babel/core` 8.
- `just check` runs `fallow dead-code`, so unused dependencies fail the gate; it misses `@types/*` packages whose runtime package is gone and binaries nothing runs, so check those by hand.

## Role

- advice

## Required

- [m1](/quest/m1/README.md) - the audit runs once per milestone

## Scheduled

- 2026-12-02 - one week after the first run, so a fast milestone does not rerun it at once
