# [XS] Match the privacy policy to Cloudflare Web Analytics

## Goal

`/privacy` (`app/src/privacy.tsx`) no longer says Hang collects no analytics
while hang.live and new.hang.live serve Cloudflare Web Analytics' beacon
(`static.cloudflareinsights.com/beacon.min.js`, which `app/test/smoke.ts`
strips before comparing pages): the policy names it.

## Plan

Found by the v0.27-v0.29 re-review (https://github.com/moq-dev/hang.live/pull/185);
cite https://github.com/moq-dev/hang.live/pull/85 under `## Caused by`: it set
out to name every third party handling user data and kept "We do not... collect
analytics" while the beacon was on.

Decided 2026-12-13 (maintainer, /quest-run): disclose Cloudflare Web Analytics in
the privacy policy (rejected: turn the beacon off).

- Disclose: list Cloudflare Web Analytics under "Service Providers" (cookieless,
  aggregate page-view and performance metrics, per Cloudflare's docs), drop
  "collect analytics" from "What We Don't Collect", and update the date.
