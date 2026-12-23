# [XS] Cap external publishers' bitrate

## Goal

The publish token `POST /room/:room/external` mints carries a `@moq/auth`
bitrate cap (`publish: { path, rate }`), so a tool streaming into a hang is
paced by the relay.

## Plan

In `app/worker/room.ts` `external`, grant `{ path: [path], rate }` instead of
`[path]`, with `rate` around 10 Mbps (room for OBS at 1080p60), and assert the
cap in `app/worker/room.test.ts`. Validate against cdn.moq.dev, not only the dev
relay: mint, then publish with the `moq.sh` CLI.

OBS and the CLI fall back to WebSocket when UDP is blocked, so before enabling the
cap, publish with both with UDP blocked too. Consider capping participants' join
tokens the same way once this works, since the cap protects nothing while a
fresh guest can still publish uncapped.

## Waiting

- moq-dev/moq: cdn.moq.dev runs a relay that accepts capped grants over QUIC and
  WebSocket. moq-relay 0.22.0 enforces them over QUIC but refuses them over
  WebSocket; [moq-dev/moq#12717](https://github.com/moq-dev/moq/pull/12717)
  lifts that and is not in a release yet. Check: cdn.moq.dev admits a publisher
  whose token carries `publish: { path, rate }` over each transport.
