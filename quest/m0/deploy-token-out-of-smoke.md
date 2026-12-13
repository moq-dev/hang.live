# [XS] Keep the Cloudflare deploy token out of the post-deploy smoke

## Goal

`just ship` runs `just verify`, and with it the Playwright smoke and its
Chromium processes, without `CLOUDFLARE_API_TOKEN` in their environment, so
only `wrangler` ever runs with the deploy token.

## Plan

Found by the v0.27-v0.29 re-review (https://github.com/moq-dev/hang.live/pull/185);
cite https://github.com/moq-dev/hang.live/pull/84 under `## Caused by`: it made
`just ship` deploy and then run `just verify` in one recipe, with the token
`.github/workflows/deploy.yml` sets for the whole `just ship` step.

- In the `ship` recipe (`justfile`), run the final `just verify` as
  `env -u CLOUDFLARE_API_TOKEN just verify ...`: `verify` only prints the
  `wrangler rollback` commands, it never runs them.
- Add a check that fails when `verify` or `smoke` can read the token, such as
  a test that runs `just ship`'s verify invocation with a sentinel token and
  asserts the smoke's environment lacks it.
