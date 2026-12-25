# [S] Drop notification sounds, Git LFS, and redundant SVGs

## Goal

Remove notification sound effects (`Sound`/`PannedSound` and `.opus` files), eliminate Git LFS across the entire repository, replace the 27 hover-cycling logo SVGs with one static logo pair, and trim bundled avatars from 50 to 12 (~450–520 KB off `app/dist`).

## Plan

Decided 2026-12-24 (maintainer, `/quest-plan`):
- ✅ Delete notification chimes and `Sound`/`PannedSound` completely, commit the 9 KB `app/public/image/icon-default-128px.png` directly in git, and remove Git LFS repo-wide (rejected: replacing `.opus` files with a synthesized WebAudio oscillator chime; keeping `.opus` files in plain git).
- ✅ Keep 1 static logo pair (`hang` + `live`/`offline`) and trim bundled avatars from 50 to 12 (rejected: procedural SVG/initials avatars; keeping all 27 logo SVGs and 50 avatar SVGs).

Implementation guidance:
- Delete `app/src/room/sound.ts`, `app/src/room/sound.test.ts`, and `app/public/notification/*.opus`. Remove `PannedSound` mixing from `app/src/room/audio.ts` (each tile's `AnalyserNode` now reads only its own broadcast `AudioNode`), and remove `sound` plumbing from `app/src/sup.tsx`, `app/src/components/profile.tsx` (if still present), `app/src/room/{index,space,broadcast}.ts`, and `app/test/room.tsx` (deleting the `Sound.prototype.load` stub).
- Un-track `app/public/image/icon-default-128px.png` from Git LFS and commit its real 9 KB PNG bytes directly in git. Remove LFS rules from `.gitattributes`, delete the broken brace-expansion `app/public/avatar/.gitattributes` and `app/public/image/.gitattributes`, remove `git-lfs` from `flake.nix`, remove `lfs: true` from `.github/workflows/deploy.yml`, remove `just app lfs` from `justfile` and `app/justfile`, and update `README.md` / `CONTRIBUTING.md`. Before landing, verify `https://hang.live/commit.txt` has already deployed [drop the smoke test's select.opus decode check](/quest/m2/drop-smoke-sound-check.md) so `just ship`'s live-commit smoke no longer fetches `/notification/select.opus`.
- Simplify `app/src/layout/logo.tsx` to render static `/image/hang/0.svg` alongside `/image/live/0.svg` or `/image/offline/0.svg` (deleting the hover cycler and the other 24 SVGs under `app/public/image/{hang,live,offline}/`).
- Keep 12 avatars (`app/public/avatar/1.svg`–`12.svg`), delete `13.svg`–`50.svg`, update `randomAvatar()` in `app/src/random.ts` to pick `1..12`, and tighten `Sanitize.avatar` (`app/src/room/sanitize.ts`) to accept only `/avatar/(1..12).svg` so returning visitors' saved `localStorage` paths (`settings.tsx`) and peers on older tabs during deploy cutover gracefully fall back to a bundled `1..12` avatar instead of 404ing. Update `app/src/room/sanitize.test.ts` and `app/src/settings.test.ts`.

## Required

- [Drop the smoke test's select.opus decode check](/quest/m2/drop-smoke-sound-check.md) - must land and deploy to `hang.live` first so `just ship`'s live-commit smoke stops fetching `/notification/select.opus`

## Related

- [Delete dead PWA badge, unused font, duplicate randomizers, and boilerplate wrappers](/quest/m2/trim-dead-weight.md)
- [Drop the pre-join preview lobby](/quest/m2/drop-preview-lobby.md)
