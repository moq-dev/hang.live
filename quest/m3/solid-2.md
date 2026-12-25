# [M] Migrate to Solid 2 without Babel

## Goal

Hang runs on Solid 2 with its native compiler (`@solidjs/compiler` and
`@solidjs/vite-plugin`) in both Vite and the test setup, with no Babel
dependency of its own and no user-visible change.

## Plan

- ✅ Migrate to Solid 2 without Babel using `@solidjs/compiler` and
  `@solidjs/vite-plugin`, dropping all Babel dev dependencies (rejected: keep
  Babel and upgrade to Babel 8 as filed; close for now).
- Target package versions (verified on npm at planning time): `solid-js`
  2.0.6+, `@solidjs/web` 2.0.6+, `@solidjs/router` 2.0.1+,
  `@solidjs/vite-plugin` 3.0.1+, and `@solidjs/compiler` 2.0.5+.
- Build and test setup:
  - Replace `vite-plugin-solid` with `@solidjs/vite-plugin` in
    `app/vite.config.ts` (Babel is only an optional peer there) and update
    `resolve.dedupe` for Solid 2 (`solid-js`, `@solidjs/web`).
  - In `app/test/setup.ts`, replace the Babel JSX transform with
    `@solidjs/compiler` returning Bun's `"ts"` loader (trial-verified across
    all 20 `.tsx` files once `classList` is replaced with `class`).
  - Drop `@babel/core`, `@babel/preset-typescript`, `@types/babel__core`,
    `babel-preset-solid`, and `vite-plugin-solid` from `app/package.json`.
    Pinned `moq/js/*` packages have no Solid dependency.
  - Update `app/tsconfig.json` (`jsxImportSource`) and `app/src/elements.d.ts`
    for Solid 2's JSX types; `prop:show` on `<moq-watch-support>` and
    `<moq-publish-support>` (`app/src/sup.tsx:154-155`) still compiles.
- Code migration across `app/` (kept in `m3` so `m2` UI simplifications land
  first; re-check call sites at start since some files may already be removed
  or simplified):
  - `classList` (25 JSX uses across 9 files) -> `class`, merging with `class`
    where both exist on the same element.
  - `createEffect` (14 uses across 5 files) -> Solid 2's separate compute and
    apply functions.
  - `createSelector` (6 uses: `app/src/controls.tsx:331,332,546,547`,
    `app/src/settings.tsx:98`, `app/src/sup.tsx:144`).
  - `onMount` (4 uses: `app/src/components/dialog.tsx:31`,
    `app/src/controls.tsx:840,1037`, `app/src/util/mobile.ts:12`).
  - `solid-js/web` imports (3 uses: `app/src/index.tsx:4`,
    `app/src/components/tooltip.tsx:3`, `app/test/media.tsx:4`) ->
    `@solidjs/web`.
  - Router (`app/src/index.tsx`): migrate to `@solidjs/router` 2
    (`createRouter`, `useRouteMatches`), preserving Not Found on empty-segment
    paths like `/a//b` and keeping the `*` room route (`RoomCanvas`) mounted
    across room switches.
- Runtime semantic changes to audit and test explicitly (run
  `bun run --cwd app test:media` in real Chromium, not only happy-dom):
  - `solid()` in `app/src/util/solid.ts` bridges every `@moq/signals` value;
    Solid 2 batches writes by microtask, so reads immediately after writes can
    see stale values.
  - Passing a function to `createSignal` now creates a derived signal — audit
    every `createSignal` call (and `solid()`) for signals storing a function
    value.
  - Refs execute before element attachment — audit any ref that relies on the
    element already being mounted.
- Cleanup:
  - Lift the 4 Solid/Babel ignores in `.github/dependabot.yml` (`solid-js`,
    `@solidjs/router`, `@babel/core`, `@babel/preset-typescript`).
  - Remove the Solid 2 note from `quest/m3/audit-deps.md` (or wherever the
    recurring dependency audit quest lives when this lands).

## Closes

- [#231](https://github.com/moq-dev/hang.live/issues/231)
