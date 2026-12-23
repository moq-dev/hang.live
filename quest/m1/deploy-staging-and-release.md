# [XS] Ship the first release

## Goal

The first release from `release` deploys production at `hang.live` through the Deploy workflow, so no quest waits on a manual `just deploy` anymore.

## Plan

Decided 2026-11-27 (maintainer, /quest-merge pick of [#84](https://github.com/moq-dev/hang.live/pull/84)): ✅ keep this follow-up, rewritten to what remains (rejected: drop).
Decided 2026-12-23 (maintainer, `/quest-yolo`): ✅ staging signs with a normal project key on moq.pro's staging relay, `cdn.kixel.wtf`: project `p4155jsey318f` ("hang.live staging"). Rejected: a separate `hang-staging` project on the live relay; a `hang/staging` prefix inside the production `hang` project; and, on 2026-12-17, having moq.pro trust a one-off `root: staging` key. Accepted cost: releases depend on moq.pro's staging relay being up, and staging no longer exercises the production relay.

- Run `just release`, merge the PR it opens into `release` with a merge commit once `Check` and `Release gate` pass, and watch its `Deploy` run go green on `hang.live`.
- `hang.live` publishes no `release.txt` yet, so this one deploy cannot publish its assets ahead of its page: for up to a minute, a visitor may get the new page without its script, which reloads once.

## Waiting

- Maintainer: cut the first release, deploying everything on `main` to production at `hang.live`? Staging's latest `Deploy` run on `main` must be green first.
  - Release now (Recommended) - production still runs an old build, and later quests wait on it
  - Hold - production stays on its old build, and every quest that needs the first release keeps waiting

## Related

- [Audit build and CI cost](/quest/m2/audit-cost.md) - weighs the deploy jobs' minutes on its next run
