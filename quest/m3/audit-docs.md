# [M] Audit the docs

## Goal

All docs outside `quest/` match the code: check claims, examples, commands, and links in the scope below against the code and fix errors in the same PR. Agent instructions belong to [Audit agent instructions](/quest/m2/audit-instructions.md). Record the audited commit below for the next run. When done, keep this quest: update the baseline in `## Plan`, move it into the next milestone's folder (`quest mv`), point `## Required` at the milestone just finished, and set a new `## Scheduled` date.

## Plan

- Baseline: `5ef36e3`, the commit the m2 run read. Start from `git diff 5ef36e3 -- README.md justfile '*/justfile' flake.nix app dev`.
- Scope: `README.md`, justfile recipe comments, `dev/` config comments, code and doc comments under `app/src` and `app/worker`, and the user-facing pages `app/src/about.tsx` and `app/src/privacy.tsx`. `AGENTS.md`, `CONTRIBUTING.md`, `REVIEW.md`, and skills belong to the `instructions` audit; `moq/` docs belong upstream.
- Check first: README claims against `flake.nix` and `dev/justfile` (ports, processes, tools), `dev/root.toml` examples against the pinned `moq-relay` config, and stale references left behind after removals or refactors.
- Check `privacy.tsx` against every third party the browser or Worker contacts (relays, analytics, and any new model downloads or external services) and against any new browser storage or tracks.
- `scripts/check-export-docs.ts` only checks that each export in `app/src` and `app/worker` has a comment, so read whether those comments still match their code.

## Role

- advice

## Required

- [m2](/quest/m2/README.md) - run once per milestone, after m2 finishes

## Scheduled

- 2026-12-30 - one week after the m2 run, so a fast-closing milestone does not rerun it at once
