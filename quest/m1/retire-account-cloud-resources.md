# [XS] Retire unused account Cloudflare resources and secrets

## Goal

Once the stateless API Worker is deployed to staging and production, the retired
D1 databases, R2 buckets, OAuth Worker secrets, `AUTH_SECRET`, and custom R2
domains are removed from Cloudflare so no unused state or credentials remain.

## Plan

- After [delete-accounts-and-persistence](/quest/m1/delete-accounts-and-persistence.md)
  has deployed to both `staging` and `live` and `just smoke` is green:
  - Delete `AUTH_SECRET`, `GOOGLE_CLIENT_SECRET`, `DISCORD_CLIENT_SECRET`, and
    `APPLE_CLIENT_SECRET` from `api-hang-staging` and `api-hang-live` via
    `wrangler secret delete`.
  - Delete the D1 databases (`db-hang-staging`, `db-hang-live`) and R2 buckets
    (`public-hang-staging`, `public-hang-live`) plus their custom domains
    (`public.new.hang.live`, `public.hang.live`).
  - Archive or delete the corresponding bws OAuth entries if no longer needed.

## Waiting

- Maintainer (action): delete the retired Cloudflare D1 databases, R2 buckets,
  `public.*.hang.live` bindings, and OAuth/`AUTH_SECRET` Worker secrets after
  the stateless API deploys to both `staging` and `live` (destructive cloud
  resource deletion requires maintainer confirmation). Check: `wrangler d1 list`,
  `wrangler r2 bucket list`, and `wrangler secret list --env live` show none of
  the retired account resources.

## Required

- [Delete accounts, persistence, and favorites; stateless token Worker and per-tab guest identity](/quest/m1/delete-accounts-and-persistence.md) - removes all code bindings before cloud resources are deleted
