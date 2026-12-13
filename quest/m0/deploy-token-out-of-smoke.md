# [XS] Keep the Cloudflare deploy token out of post-deploy verification

## Goal

`just verify`, and with it the Playwright smoke and its Chromium processes,
runs without `CLOUDFLARE_API_TOKEN` in its environment, whether `just ship`
calls it after a deploy or an operator reruns it by hand.

## Plan

Found by the v0.27-v0.29 re-review (https://github.com/moq-dev/hang.live/pull/185);
cite https://github.com/moq-dev/hang.live/pull/84 under `## Caused by`: it made
`just ship` deploy and then run `just verify` in one recipe, with the token
`.github/workflows/deploy.yml` sets for the whole `just ship` step.

- Unset the token at the top of the `verify` recipe (`justfile`), with a
  one-line comment on why: `verify` only prints the `wrangler rollback`
  commands, it never runs them.
