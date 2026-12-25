# [S] Delete dead PWA badge, unused font, duplicate randomizers, and boilerplate wrappers

## Goal

Remove dead dependencies, unused assets/code, and mechanical boilerplate across `app/`:
- No PWA `Badge` class (web-only app without a manifest or service worker).
- No `@fontsource-variable/montserrat` or `unique-names-generator` dependency; compact clean word lists drive both display names and room placeholders without stale meme slang while preserving at least today's room-name entropy (~19,000+ combinations).
- No `Opacity()` JS `requestAnimationFrame` fade loop, single-caller `Divider`, duplicate inline keyframe `<style>` blocks, or six boilerplate WebGL `Uniform*` wrapper classes.

## Plan

Decided 2026-12-24 (maintainer, `/quest-plan`):
- ✅ Plan safe + structural simplification cuts (`#1`–`#6`) while keeping WebGL, SolidJS, MoQ Boy game, and remote tile moving (rejected: aggressive 50%+ cut touching sacred cows; dead-weight-only subset).

Implementation guidance:
- Delete `app/src/components/badge.ts`, `app/src/components/badge.test.ts`, and `Badge` usage in `app/src/sup.tsx`.
- Drop `@fontsource-variable/montserrat` from `app/package.json` and `app/index.css` (leaving `header` on `system-ui`).
- Drop `unique-names-generator` from `app/package.json` and delete `app/src/util/random.ts`; replace both in `app/src/random.ts` with compact space-separated clean adjective and noun strings (at least ~140 adjectives × ~140 nouns = ≥19,600 combinations, matching or exceeding `util/random.ts`'s ~18,270 pairs so public `"Start a room"` names do not collide) serving `randomName()`, `randomRoom()`, and `randomAvatar()`.
- Replace `Opacity()` (`app/src/controls.tsx`) on the `Volume` slider with a CSS `transition-opacity` class.
- Inline `app/src/components/divider.tsx` into `app/src/layout/web.tsx` and delete the file; move duplicated `slideInFromLeft`/`slideInFromRight`/`fadeIn` keyframes out of inline `<style>` tags in `app/src/controls.tsx` and `app/src/layout/app.tsx` into `app/index.css` (or drop them if `simplify-controls-ui` lands first).
- Replace `Uniform1f`/`Uniform2f`/`Uniform3f`/`Uniform4f`/`Uniform1i`/`UniformMatrix4fv` and `createUniform*` in `app/src/room/gl/shader.ts` with direct `WebGLUniformLocation` lookups (`shader.uniform(name)`) and `gl.uniform*` calls.
- Do not touch `@iconify-json/material-symbols`, root `wrangler`, or `rsync` (tracked in [#232](https://github.com/moq-dev/hang.live/issues/232)), and leave `.gitattributes` to [drop sounds, Git LFS, and extra SVGs](/quest/m2/drop-sounds-lfs-extra-svgs.md).

## Related

- [Simplify controls and drop bespoke UI micro-components](/quest/m2/simplify-controls-ui.md)
- [Drop notification sounds, Git LFS, and redundant SVGs](/quest/m2/drop-sounds-lfs-extra-svgs.md)
