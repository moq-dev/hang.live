# [XS] Require the live release's asset list on every deploy

## Goal

`just ship` fails loud when the live site serves no `release.txt`, instead of warning and deploying without the previous release's assets.
[#165](https://github.com/moq-dev/hang.live/pull/165) tolerates its absence only so the first deploy of each environment can publish one; after that, a missing list means a broken deploy path, and silently skipping it reopens the version skew where an open page loses its lazy chunks.

## Plan

- Staging (`new.hang.live`) and live (`hang.live`) both serve `/release.txt` as a list since the 2026-12-23 release ([#213](https://github.com/moq-dev/hang.live/pull/213)), so turn the warning branch in `just ship` into an error naming the URL.
- Check with `curl -fsS https://hang.live/release.txt` and `curl -fsS https://new.hang.live/release.txt` before starting.
