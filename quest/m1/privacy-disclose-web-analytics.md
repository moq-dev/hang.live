# [XS] Match the privacy policy to Cloudflare Web Analytics

## Goal

`/privacy` (`app/src/privacy.tsx`) no longer says Hang collects no analytics
while hang.live and new.hang.live serve Cloudflare Web Analytics' beacon
(`static.cloudflareinsights.com/beacon.min.js`, which `app/test/smoke.ts`
strips before comparing pages): either the policy names it, or the beacon is
off and the smoke stops stripping it.

## Plan

Found by the v0.27-v0.29 re-review (https://github.com/moq-dev/hang.live/pull/185);
cite https://github.com/moq-dev/hang.live/pull/85 under `## Caused by`: it set
out to name every third party handling user data and kept "We do not... collect
analytics" while the beacon was on.

- Disclose: list Cloudflare Web Analytics under "Service Providers" (cookieless,
  aggregate page-view and performance metrics, per Cloudflare's docs), drop
  "collect analytics" from "What We Don't Collect", and update the date.
- Disable: turn Web Analytics off for both zones' sites in the Cloudflare
  dashboard (record which setting), then delete the beacon filter in
  `app/test/smoke.ts` so a returning beacon fails the smoke.

## Waiting

- Maintainer: hang.live serves Cloudflare Web Analytics' beacon, but its privacy policy says it collects no analytics. Should the policy disclose it, or should the beacon be turned off?
  - Disclose it (Recommended) - a copy change; keeps aggregate traffic numbers for promoting the showcase
  - Turn it off - keeps the "no analytics" promise, loses traffic numbers, and needs a dashboard change only the maintainer can make
