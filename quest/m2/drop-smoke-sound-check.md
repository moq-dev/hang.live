# [XS] Drop the smoke test's select.opus decode check

## Goal

Remove the `/notification/select.opus` fetch-and-decode check from `app/test/smoke.ts` in its own deploy ahead of deleting the notification `.opus` files, so `just ship`'s live-commit smoke never fails when those files are removed.

## Plan

Decided 2026-12-25 (from PR review of `/quest-plan` simplification quests):
- ✅ Split removing the `select.opus` smoke check into its own release before deleting `.opus` assets and Git LFS (rejected: deleting both in one PR, because `just ship` runs the currently live commit's `app/test/smoke.ts` against the new build's assets, where a missing `/notification/select.opus` returns `index.html` and aborts every deploy).

Implementation guidance:
- Delete the `"the join sound decodes"` step (`app/test/smoke.ts:142-152`) while leaving `app/public/notification/*.opus` and Git LFS untouched in this PR.
- Once merged, the `Deploy` workflow ships this commit to `hang.live` and updates `/commit.txt`, unblocking [drop notification sounds, Git LFS, and redundant SVGs](/quest/m2/drop-sounds-lfs-extra-svgs.md).

## Related

- [Drop notification sounds, Git LFS, and redundant SVGs](/quest/m2/drop-sounds-lfs-extra-svgs.md)
