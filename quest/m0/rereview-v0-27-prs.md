# [M] Re-review PRs merged under quest v0.27.0-v0.29.0

## Goal

Re-review non-bot PRs merged in `moq-dev/hang.live` while `quest` ran the flat `0/1/2`
risk-tier review policy (commit `556d816002` / `v0.27.0` through `v0.29.0`,
before `v0.30.0`'s 7-rung `(size + risk)` reviewer ladder from
https://github.com/kixel-ai/quest/pull/957), triage any real bugs still present
on `main`, and fix straightforward ones or file follow-up quests (linking the
originating PR under `## Plan` and recording `## Caused by` in every merged
fixing PR's body).

Under `quest` `v0.27.0`–`v0.29.0`, PRs were under-reviewed relative to the
`v0.30.0` ladder in four ways:

1. `low` PRs received zero local review (`passed with no local reviewer`)
   instead of Sol (`medium`/`high`/`xhigh`, or Sol + Opus on `L`/`XL`).
2. `XS` and `S` `medium` PRs ran `sol("low")` / `sol("medium")` instead of
   `sol("high")` / `sol("xhigh")`.
3. `M`, `L`, and `XL` `medium` PRs ran only 1 seat (Sol alone) instead of 2
   seats (Sol `xhigh` + Opus `medium`/`high`).
4. `XS`, `S`, and `M` `high` PRs ran Sol below `xhigh` (`low`/`medium`/`high`).

Non-goals: re-reviewing `moq-bot` pin bumps, pure `quest/` plan deletions, or
diffs already superseded or reverted on `main`.

## Plan

Decided 2026-11-27 (maintainer): file re-review quests across active Quest
repositories scoped by the `quest` versions used during the `0/1/2` window.

Repository window:

- `quest` versions observed in `moq-dev/hang.live`: `v0.27.0` (#41), `v0.28.0` (#67), `v0.28.1` (#70), `v0.29.0` (#90).
- Closed upper bound: `chore: bump quest to v0.30.0` (#93) merged `2026-11-27T22:59:59Z`.
- Sole lower bound: `2026-11-25T07:34:04Z` (when `kixel-ai/quest#882` merged and hosts began adopting the flat policy; first repo bump was `v0.28.0` in #67).
- Volume: 44 non-bot PRs merged between the lower bound and #93.
- Check both `quest review` commit statuses across each PR's commits and `## Review` PR bodies.

Decided 2026-12-13 (maintainer, `/quest-run`, from a pre-start `quest advise`):
✅ narrow the re-review to code that still exists after the 2026-12-12 showcase
pivot and run the pinned reviewer ladder in full rather than crediting missing
seats (rejected: the 2026-11-27 scope of every non-bot PR with per-seat
coverage accounting against a frozen `v0.30.0` rung table). The pivot's
deletions (accounts, OAuth, D1, R2, favorites, memes, TTS, markdown chat) have
landed, so most of the window's largest high-risk diffs no longer exist on
`main`, and seven PRs are plan prose the pivot rewrote.

Steps:

1. Enumerate every non-bot PR merged in `moq-dev/hang.live` starting at
   `2026-11-25T07:34:04Z` and continuing through `chore: bump quest to v0.30.0`
   (#93, `2026-11-27T22:59:59Z`). Classify PRs near both transitions, and any
   PR merged later whose reviews predate `v0.30.0` (such as #87 and #89), by
   their recorded review runs rather than merge time.
2. Exclude, recording why: `moq-bot` pin bumps; PRs whose diff is only under
   `quest/` (such as #40, #52, #58, #61, #66, #72, #79); PRs whose merged diff
   is entirely gone or superseded on current `main`; and PRs whose `## Review`
   record or `quest review` status already shows a pass at the rung the pinned
   `quest review` assigns to that diff. For a mixed PR, keep only the files
   whose changed lines survive on `main` (check with `git blame`).
3. For each retained PR, run the pinned `quest review` ladder in full,
   read-only, against the surviving part of its merged diff, using the rung
   the pinned tool assigns rather than a hand-copied table. First confirm
   `quest review` can target a historical base and head without posting
   statuses to merged commits; if it cannot, run one top-rung review of the
   current-`main` versions of the surviving files and attribute findings to
   PRs with `git blame`. Order the queue by risk (high first), never dropping
   a retained PR.
4. Verify every reported `high` or `medium` finding against current `main` and
   drop false positives and already-fixed ones. Fix only trivial ones inline;
   route every fix that needs tests to its own follow-up quest citing the
   originating PR under `## Plan`, so each fixing PR carries one
   `## Caused by` origin.
5. The PR body carries a ledger with one row per enumerated PR: excluded and
   why, or the rung run, the run, and each finding's disposition.
