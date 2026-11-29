# [M] Investigate job Production smoke / Smoke

## Goal

Kixel Quest measured what the Plan lists and filed it here on its own. For each finding:

1. Diagnose its cause, starting from the culprit's diff and sessions where it has them.
2. Have a second session, one that did not write the diagnosis, try to refute it, and diagnose again when it does.
3. Fix it, accept it with the reason recorded in this Plan, or improve on it further. A fix carries the measurement that shows it.

Then look past the finding: make the related improvements the diagnosis turns up where they fit here, and add the rest as follow-up quests.

## Plan

Each finding keeps the comment Kixel Quest finds it by, so a later run that sees it again adds its sighting here instead of filing it anew.

### `job Production smoke / Smoke`: flake

<!-- kixel.quest finding {"series":"job Production smoke / Smoke","culprit":null} -->

- Series: [`job Production smoke / Smoke`](https://github.com/moq-dev/hang.live/actions/runs/46142322820/attempts/1), in %.
- A flake: fix it at the root cause now, or disable it until it is fixed and record that here. Never retry it, wait it out, or loosen what it checks. This quest stays open until it is fixed and enabled again.
- 2026-11-29: 50 % against a baseline of 0 %, +50 %, at [`c703735`](https://github.com/moq-dev/hang.live/commit/c7037358adb3b4e58a3d646a68efe03bbd1ae940). Failed in run 46142322820 attempt 1 and passed in run 46099718138 attempt 1 of Production smoke, failing 1 of the 2 times it ran on its commit.
