# [L] Ship every merge to production and delete staging

## Goal

A merge to `main` reaches `hang.live` only after every version it serves on the way passed `just smoke` from two browsers before any visitor got it, and nothing of staging, the `release` branch, or the release gate remains. If that check cannot run on an unreleased version, nothing changes and the measurements go to the maintainer.

## Plan

Decided 2026-12-23 (maintainer, `/quest-yolo`): ✅ try it on one version, then switch if the check passes there (rejected: ask again after the trial, keep staging and releases). This reverses the 2026-11-26 split, made while Hang still had accounts and a database.

Trial first, changing nothing visitors see:

- Upload `main` to `hang-live` without traffic (`wrangler versions upload`) and run `just smoke` on its [Version URL](https://developers.cloudflare.com/workers/versions-and-deployments/version-urls/). The version needs `RELAY_SECRET`: the key is `hang-live-relay-key` in `bws` (project `Deploy`), and `hang-live` had no script when it last deployed, so attach the secret to the uploaded version instead of deploying one just to hold it.
- Two browsers must join through the production relay from that URL. Measure the time from merge to live against today's staging deploy (about 120 s).

If it passes, in the same PR:

- `just ship` keeps its two steps, since a new page served before its assets have spread fails to load: first the live page with both builds' assets and the new Worker, then the new page. Upload both versions without traffic, run `just smoke` on each one's Version URL, and only then move traffic to the first and, once it has spread, the second. Keep printing the rollback command.
- `main` deploys production, so the `live` GitHub environment admits `main` instead of `release`. Keep its token out of install and build steps, as `deploy.yml` does now.
- Production smoke runs `main`'s smoke.
- Delete `release-gate.yml`, `check.yml`, the `just release` recipe, the `staging` environment in `app/wrangler.jsonc`, the staging parts of `deploy.yml`, and the Releases docs they leave behind.
- After the first production deploy from `main` passes, delete the `hang-staging` Worker with `new.hang.live`, the `staging` GitHub environment, the `release` branch and its ruleset, and the `hang.live staging` project on `cdn.kixel.wtf`.

A tab open since the last release still renews through `api.hang.live`, so leave both API Workers alone: [their retirement](/quest/m2/merge-api-into-app-worker.md) follows this.
