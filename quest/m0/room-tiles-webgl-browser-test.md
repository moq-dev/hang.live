# [S] Fix the failing "room tiles draw each peer through WebGL" browser test

## Goal

`app/test/media.browser.ts` "room tiles draw each peer through WebGL and again after a lost context" passes on this host's `just check` (the pre-push run), found by the drop-audit-quests PR whose docs-only change failed it twice at head `d8dddea`.

## Plan

- Reproduce on a clean `main` checkout first to confirm it is independent of any PR, then find the root cause (SwiftShader frame fill, fake-media encode starvation against the 10 s `drawn` timeout, or the lost-context restore path). Fix it without retries, sleeps, or looser assertions.
- The same file's WebGL2-fallback test times out at bun's 5 s default (open issue [#151](https://github.com/moq-dev/hang.live/issues/151)); check whether both share a cause such as browser launch cost and fix them together if so.
