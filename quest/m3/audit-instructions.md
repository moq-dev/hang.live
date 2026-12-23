# [XL] Audit agent instructions

## Goal

Every file agents load from this repository (`AGENTS.md` at all depths, `CONTRIBUTING.md`, `REVIEW.md`, skills, hook context) is concise, consistent, current with harness and model guidance, and effective against the evidence in PRs, reviews, and session transcripts since the baseline below. Report session transcript evidence only as counts and paraphrase, never quotes. Cut and consolidate before adding rules, and replace enforceable prose with checks. Report quest-shipped stubs and user-level files as follow-ups. Record the new baseline here for the next run. When done, keep this quest: update the baseline in `## Plan`, move it into the next milestone's folder (`quest mv`), point `## Required` at the milestone just finished, and set a new `## Scheduled` date.

## Plan

Baseline from the m2 run ([moq-dev/hang.live#229](https://github.com/moq-dev/hang.live/pull/229)): read through 2026-12-23 at `main` 5ef36e3.

- Harnesses: Claude Code (`claude-opus-5-5`, `claude-sonnet-5-5`, `claude-opus-5-6`) wrote most PRs; Antigravity (`gemini-4-neon`) wrote several. Codex (`gpt-6.2-sol`, `gpt-6.3-astra`, `gpt-6.2-astra`) led first-seat reviews; Claude Code (`claude-opus-5-5`, `claude-opus-5-6`, `claude-sonnet-5-5`) ran second-seat reviews.
- Transcripts scanned since 2026-11-27 (`#60` merge) across reachable hosts: 115 Claude Code sessions and 92 Codex sessions; telemetry recorded 6 Antigravity sessions.
- Loaded sizes:
  - Claude Code: root `AGENTS.md` 549 B; `app/AGENTS.md` 1,482 B on demand (auto-loaded on `Read` under `app/`); 13 skill stubs totaling 2,018 description chars (`.claude/skills/` 6,371 B total); `quest hook` SessionStart context is 8,150 chars.
  - Codex and Antigravity: root `AGENTS.md` only; `.agents/skills/` descriptions also total 2,018 chars (4,418 B total). Codex reads a nested file only when started under it; Antigravity never does. `quest review` injects `AGENTS.md`, `app/AGENTS.md`, and `REVIEW.md` from base.
- Guidance pages: `quest guide prompting` / `quest context prompting`, plus current Claude Code, OpenAI Codex (GPT-6.2/6.3), and Antigravity (Gemini 4) guidance checked 2026-12-23.
- Rules kept against the evidence:
  - `AGENTS.md` "never npm" for `@moq/*`: zero violations in 118 merged PRs since 2026-11-25; kept as one line rather than adding a custom check script.
  - `AGENTS.md` `just dev` rule: all 11 non-review Claude sessions that started `just dev` stopped it when done.
  - `REVIEW.md` `Mixed versions` and `app/AGENTS.md` compatibility note: caught real cutover findings in #178 and checked #210.
  - `Boundaries` in `REVIEW.md` and `app/AGENTS.md`: now enforced by Biome `noRestrictedImports` and `noRestrictedGlobals` in `biome.jsonc`.
- Out of scope here: the quest skill stubs and `Quests:` reference line (`kixel-ai/quest`), and user-level dev-shell and quest hooks.

Check first:
- Confirm Claude sessions still auto-load `app/AGENTS.md` on `Read` under `app/`, and no `CLAUDE.md` or repository SessionStart hook has come back.
- Check whether redundant `quest context` Bash calls dropped after SessionStart hook injection (17 of 47 hooked Claude sessions still ran it redundantly in this window).
- Check whether `bun run --cwd app test:app <path>` stopped agents from retyping `--isolate --conditions=browser --preload ./test/setup.ts` (7 Claude sessions did in this window).

## Role

- advice

## Required

- [m2](/quest/m2/README.md)

## Scheduled

- 2026-12-30 - one week after the m2 run
