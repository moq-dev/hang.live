# [M] Investigate scheduled Production smoke / Smoke

## Goal

Kixel Quest measured what the Plan lists and filed it here on its own. For each finding:

1. Diagnose its cause, starting from the culprit's diff and sessions where it has them.
2. Have a second session, one that did not write the diagnosis, try to refute it, and diagnose again when it does.
3. Fix it, accept it with the reason recorded in this Plan, or improve on it further. A fix carries the measurement that shows it.

Then look past the finding: make the related improvements the diagnosis turns up where they fit here, and add the rest as follow-up quests.

## Plan

Each finding keeps the comment Kixel Quest finds it by, so a later run that sees it again adds its sighting here instead of filing it anew.

### `scheduled Production smoke / Smoke`: failure

<!-- kixel.quest finding {"series":"scheduled Production smoke / Smoke","culprit":null} -->

- Series: [`scheduled Production smoke / Smoke`](https://github.com/moq-dev/hang.live/actions/runs/46142322820/attempts/1).
- 2026-11-29: 1 against a baseline of 0, +1, at [`c703735`](https://github.com/moq-dev/hang.live/commit/c7037358adb3b4e58a3d646a68efe03bbd1ae940). Failed in run 46142322820 attempt 1; run 46099718138 passed it on the same commit.
