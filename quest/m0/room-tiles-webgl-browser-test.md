# [S] Fix the failing "room tiles draw each peer through WebGL" browser test

## Goal

`app/test/media.browser.ts` "room tiles draw each peer through WebGL and again after a lost context" passes reliably on this host's `just check` and `just ci`. The drop-audit-quests PR saw it fail twice at head `d8dddea`, but recorded no failure output.

## Plan

Decided 2026-12-12 (maintainer, /quest-run): ✅ park until the test fails again; land the failure diagnostics now (rejected: delete the quest, keep it ready).

- The test now prints both pages' `roomTest.state()` and the collected page errors when it fails. Root-cause from that output once the test fails again, and fix without retries, sleeps, or looser assertions.
- Already ruled out as reproducers on `main` `bb72bbd` (none failed): an unloaded run, five runs pinned to one core (9.4 s of the 30 s budget), page CPU throttling up to 32× (25 s), three cold Vite cache runs on one core (no HTTP errors; `marked`, imported only from the chat worker, is optimized mid-run every time), and a full `just check`. The default Codex sandbox blocks the relay's UDP bind, which fails every browser test, not just this one.

## Waiting

- hang.live `just check` or `just ci`: the test fails again on some host, printing the new diagnostics (both pages' `roomTest.state()` and page errors). No reproducer exists until then; resume from that output.
