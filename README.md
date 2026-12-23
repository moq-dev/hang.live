# Hang

Real-time communication platform built on [Media over QUIC](https://moq.dev).

Try it at [hang.live](https://hang.live).

## Architecture

Hang is a web application built on the open-source [MoQ](https://github.com/moq-dev/moq) media streaming library:

- **app/src** — Web frontend built with SolidJS, Vite, and Tailwind CSS v4
- **app/worker** — Stateless Cloudflare Worker that serves the frontend and signs its MoQ relay tokens

Real-time media is streamed over WebTransport using the MoQ protocol, through [moq.pro](https://moq.pro) relays in production and a local relay in development.

## Project Structure

```
app/        Web frontend (SolidJS + Vite) and the Cloudflare Worker serving it
dev/        Local relay and auth service config
moq/        Pinned MoQ submodule, consumed as Bun workspaces
quest/      Planned work (see quest/README.md)
```

## Getting Started

Install [Nix](https://nixos.org) with the `nix-command` and `flakes` experimental features enabled, and [direnv](https://direnv.net); the dev shell in `flake.nix` provides the build and dev tools, including the `moq-relay` and `moq` binaries `just dev` runs (install [`quest`](https://github.com/kixel-ai/quest) on the host for `just check` and quest commands).
The shell supports Linux and Apple Silicon macOS.
Without Nix, put the tools that dev shell lists on your `PATH` yourself.

```sh
git clone --recurse-submodules https://github.com/moq-dev/hang.live.git
cd hang.live
direnv allow
git lfs pull
just install
just dev
```

In an existing checkout, run `git submodule update --init` first.
`git lfs pull` fetches the media assets a clone leaves as pointers when Git LFS is only in the dev shell.

`just dev` starts these processes concurrently:

- **app** — Vite dev server on port 1420, passing token requests on to the Worker
- **worker** — Cloudflare Workers dev server (via wrangler) on port 3000
- **relay** — MoQ relay server on port 4443
- **auth** — Local token verification service on port 4440

## Commands

| Command | Description |
| --- | --- |
| `just install` | Install workspaces and decoder assets |
| `just dev` | Run all dev servers |
| `just check` | Run quest validation, the unused-code and export-comment checks, type checks, linting, and tests |
| `just fix` | Auto-fix formatting and lint issues |
| `just build` | Build the app and its decoder assets |
| `just deploy <env>` | Deploy the app and its Worker to `staging` or `live` by hand, then check the site |
| `just release` | Open the PRs that release `main` to production |

`just --list` shows the rest.

## MoQ (Media over QUIC)

Hang uses [moq](https://github.com/moq-dev/moq), an open-source library for real-time media streaming over WebTransport and QUIC.
The `@moq/*` packages resolve from the pinned `moq/` submodule as Bun workspaces, and the Nix flake builds `moq-relay`, `moq`, and the `@moq/libav` decoder from the same revision.
Without Nix, the decoder build downloads that version's published npm tarball instead.
See [moq.dev](https://moq.dev) for full documentation.

## Contributing

See [CONTRIBUTING.md](CONTRIBUTING.md) for setup, checks, and the Quest workflow.
The [quest backlog](quest/README.md) tracks planned bugs and improvements.

## License

Dual-licensed under [MIT](LICENSE-MIT) or [Apache 2.0](LICENSE-APACHE), at your option.
