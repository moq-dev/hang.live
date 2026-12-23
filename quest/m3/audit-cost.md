# [L] Audit build and CI cost

## Goal

The checks, tests, builds, and shipped artifacts each earn their cost: measure them against the baseline below, delete what does not pay for itself, move slow checks out of the gate, and fix regressions or add them as follow-ups. Feature, release-target, and build-vs-runtime trade-offs are maintainer decisions. Record new baselines and rejected approaches here for the next run. When done, keep this quest: update the baseline in `## Plan`, move it into the next milestone's folder (`git mv`, since `quest mv` refuses a claimed quest), point `## Required` at the milestone just finished, and set a new `## Scheduled` date.

## Plan

- Baseline from the second run (2026-12-23, `main` at 5ef36e35). GitHub's runners are free for this public repository, so their minutes cost waiting, not money.
  - Local `just ci` (32 cores, load 22): 26 s with nothing cached, 17 s of it `app-test-media`; 0.6 s with every pass cached; 2-5 s after a quest-only commit.
    `app-test-media` was 14 s on the first run and has since gained the WebGL and bundle-reload tests.
  - `Queue / Check` (self-hosted `azure-x64`): 45-78 s when the app changed, 28 s of it `app-test-media`; 25-29 s for quest-only changes, about 10 s of it entering the dev shell and `quest test` hashing it.
  - Release PRs' `Check` (hosted): 122 s: checkout 8 s, Nix 6 s, building Quest 23 s, dev shell about 28 s, checks 45 s, build 5 s.
    This was measured before the run gave the flake one nixpkgs and made the job run `just ci`; expect 5-15 s less.
  - `Deploy` (hosted, 9 passing runs): 104-196 s, median 120 s: checkout and Nix 15-20 s, package 45-75 s (nearly all of it the dev shell's downloads, the Vite build 2 s), ship 20-125 s.
    Ship is mostly `scripts/spread.ts` waiting for Cloudflare, 2-55 s each time and twice when an asset changed; the smoke takes about 10 s.
  - `Production smoke`: 54-78 s when it passes, four times a day.
  - A cold dev shell downloads moq's source (9-10 s hosted), nixpkgs (5-11 s), and `rust-overlay` (6-8 s), then about 240 store paths (490 MB, 4 s hosted).
    The run removed a second nixpkgs (6-15 s hosted, 1-5 s on `desktop`) by following moq's `quest` pin.
  - Artifacts: `app/dist` is 2.6 MB: the main JS chunk 1.27 MB (400 KB gzip, 381 KB on the first run), the avatars 0.39 MB, and no source maps. The Worker uploads 155 KB (37 KB gzip).
    Before minification, `@moq/net` is 56% of the main chunk and the app's own code about 10%, so shrinking it is upstream work.
- Rejected, so don't retry without new evidence:
  - Skipping the staging deploy for quest-only merges (3 of 13 merges in the last week, 19 of 119 in the last month): it would save about 2 free runner-minutes each, and no one waits on them.
    `Release gate` requires a staging deploy of the exact tree it releases, so a skip would block any release whose newest merge is quest-only until the gate also ignored `quest/`.
  - A dev shell for deploys without the relay: `just package` builds `moq-libav` from moq's flake, which downloads the same nixpkgs and `rust-overlay` anyway.
  - `moq.url = "path:./moq"` with `self.submodules`: it gives identical derivations and drops the duplicate pin, but on a clean checkout Nix clones all of moq again (41 s and 455 MB, against 9-10 s).
  - Running `quest test` in the queue without entering the dev shell first: 0.6-2.5 s saved, for a command that differs from the local `just ci`.
  - magic-nix-cache, when the hosted `Check` job ran on every PR: every PR re-uploaded the closure (72-133 s), and even a populated cache was slower than the binary caches (36-39 s instead of 24-27 s).
  - Path-filtering `Check`: the `release` ruleset requires it, so a filter needs a job that still reports.
  - Shortening the media test: every phase is real media round-trips guarding the m0 capture bugs; coverage cuts belong to the `code` audit.
- Check first:
  - Whether the flake still locks one nixpkgs for the dev shell: `nix flake archive --json --dry-run` lists every input's store path.
  - The next release PR's `Check` and the next deploys against the numbers above (`gh api repos/moq-dev/hang.live/actions/runs/<id>/jobs`).
  - Whether `moq-dev/moq` still makes evaluating its packages unpack `rust-overlay`.

## Role

- advice

## Scheduled

- 2026-12-30 - one week after the second run, so a fast milestone does not rerun it at once

## Required

- [m2](/quest/m2/README.md) - the showcase work this audit measures
