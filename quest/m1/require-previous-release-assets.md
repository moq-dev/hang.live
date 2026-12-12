# [XS] Require the live release's asset list on every deploy

## Goal

`just ship` fails loud when the live site serves no `release.txt`, instead of warning and deploying without the previous release's assets.
[#165](https://github.com/moq-dev/hang.live/pull/165) tolerates its absence only so the first deploy of each environment can publish one; after that, a missing list means a broken deploy path, and silently skipping it reopens the version skew where an open page loses its lazy chunks.

## Plan

- Once staging (`new.hang.live`) and live (`hang.live`) both serve `/release.txt` as a list rather than `index.html`, turn the warning branch in `just ship` into an error naming the URL.
- Check with `curl -fsS https://hang.live/release.txt` and `curl -fsS https://new.hang.live/release.txt` before starting.

## Waiting

- Maintainer (action): ship a release containing #165 to `hang.live`, so the live site publishes `release.txt`; verify with `curl -fsS https://hang.live/release.txt | head`, which lists `assets/` file names instead of HTML.
