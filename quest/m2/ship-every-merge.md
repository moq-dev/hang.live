# [S] Check the first deploy from main and delete staging

## Goal

`hang.live` serves a build that a merge to `main` deployed, checked before any visitor got it, and nothing of staging, the `release` branch, or the release gate remains.

## Plan

Decided 2026-12-23 (maintainer, `/quest-yolo`): ✅ ship every merge to production and delete staging, after a trial proved two browsers can join through a version's own URL (rejected: keep staging and releases). [#237](https://github.com/moq-dev/hang.live/pull/237) made the switch and holds the trial's numbers; what is left could only follow its merge.

Run `wrangler` as `bun wrangler` in `app/` inside `nix develop`, with `CLOUDFLARE_API_TOKEN` from `cloudflare-hang-staging` in `bws`. In order:

1. Before the merge, the `live` GitHub environment was opened to `main`, which the first deploy needs. Check: `gh api repos/moq-dev/hang.live/environments/live/deployment-branch-policies` lists `main`. If not, add it with `gh api -X POST` to the same path, `-f name=main -f type=branch`, and run `gh workflow run deploy.yml`.
2. Check the first deploy: the `Deploy` run of the merge (or of a later one, since a run `main` has moved past skips itself) is green and its log ends in `Deployed.`; `curl https://hang.live/deploy.txt` answers one line starting with a number, not a page; `just smoke https://hang.live` passes; and `curl -X POST -d '{}' https://hang.live/room/hang-smoke-check/join` answers a `cdn.moq.dev` relay, which only the app's own Worker does.
   - If the run failed, its last error says what visitors get. `no visitor has a new version` means `hang.live` is untouched. A version without a URL needs `wrangler triggers deploy --env live`; one without `RELAY_SECRET` needs `wrangler versions secret put RELAY_SECRET --env live`, fed `hang-live-relay-key` from `bws` on stdin. Then run `gh workflow run deploy.yml`.
   - To roll back: `gh workflow disable deploy.yml`, then `gh run cancel <id>` for each run `gh run list --workflow deploy.yml` shows unfinished, so neither a queued run nor the next merge deploys over it. Once they stopped, `wrangler rollback 56c13fad-95b3-4539-b4fd-17dc61fe66e3 --env live --yes`. That build signs through `api.hang.live`, so it needs that Worker. Stop there and leave staging and `release` until a deploy from `main` passes.
3. Once that deploy passed, delete, looking at each first:
   - the `Release branch` ruleset, then the branch it protects: `gh api -X DELETE repos/moq-dev/hang.live/rulesets/28228633`, `gh api -X DELETE repos/moq-dev/hang.live/git/refs/heads/release`. It holds nothing `main` lacks but merge commits: `git log --no-merges origin/main..origin/release` lists nothing.
   - `release` from the `live` environment: `gh api -X DELETE repos/moq-dev/hang.live/environments/live/deployment-branch-policies/68491447`.
   - the `staging` environment: `gh api -X DELETE repos/moq-dev/hang.live/environments/staging`.
   - the `hang-staging` Worker, which takes `new.hang.live` with it: `wrangler delete --name hang-staging`. Check: `https://new.hang.live` no longer answers, and `https://hang.live` does. Leave `api-hang-staging` and `api-hang-live` alone: [their retirement](/quest/m2/merge-api-into-app-worker.md) follows this.
   - the `hang.live staging` project (`p4155jsey318f`) in the dashboard of moq.pro's staging, whose relay is `cdn.kixel.wtf`, and then its key, `hang-staging-relay-key` in `bws`.
4. Delete this quest.
