# [M] Re-review code merged under quest v0.27.0-v0.29.0

## Goal

Code that non-bot PRs merged into `moq-dev/hang.live` while `quest` ran the
flat `0/1/2` risk-tier review policy (`v0.27.0` through `v0.29.0`, before
`v0.30.0`'s `(size + risk)` reviewer ladder from
https://github.com/kixel-ai/quest/pull/957) and that still exists on `main`
gets one top-rung review, and every real bug it finds is fixed or tracked by
a follow-up quest attributed to its originating PR.

Non-goals: `moq-bot` pin bumps, PRs touching only `quest/`, and code no longer
on `main`.

## Plan

Decided 2026-11-27 (maintainer): file re-review quests across active Quest
repositories scoped by the `quest` versions used during the `0/1/2` window.

Decided 2026-12-13 (maintainer, `/quest-run`, from a pre-start `quest advise`
and the review of https://github.com/moq-dev/hang.live/pull/181): ✅ audit the
surviving code once at the top rung and attribute findings with `git blame`
(rejected: per-PR historical replays at each PR's rung with per-seat coverage
crediting against a frozen `v0.30.0` table). The 2026-12-12 showcase pivot
deleted accounts, OAuth, D1, R2, favorites, memes, TTS, and markdown chat,
which held most of the window's largest high-risk diffs, and rewrote the plan
prose seven of its PRs added, so most historical replays would review code
that no longer exists.

Window: non-bot PRs merged from `2026-11-25T07:34:04Z` (when
`kixel-ai/quest#882` merged and hosts began adopting the flat policy) through
`chore: bump quest to v0.30.0` (#93, `2026-11-27T22:59:59Z`), 44 PRs, plus any
PR merged later whose reviews predate `v0.30.0` (such as #87 and #89),
classified by their recorded review runs.

Steps:

1. Enumerate the window's PRs and exclude `moq-bot` pin bumps and PRs whose
   diff is only under `quest/` (such as #40, #52, #58, #61, #66, #72, #79).
2. Collect the files the remaining PRs changed that still exist on `main`, and
   run one `quest review` at the top rung the pinned tool offers over the
   current-`main` versions of those files, read-only.
3. Verify every `high` or `medium` finding against current `main` and drop
   false positives. Attribute each real finding to its originating PR with
   `git blame`, and route each fix to its own follow-up quest citing that PR
   under `## Plan`, so every fixing PR carries one `## Caused by` origin.
4. The PR body carries a ledger with one row per enumerated PR: excluded and
   why, or covered by the audit with its attributed findings and their
   dispositions.
