# [M] Audit scheduled CI and cold builds

## Goal

Scheduled, release-gate, and dispatched CI runs carry only essential signal and run warm: table each job's pass rate, duration, cache hits, and job-hours from forge history; fix cold builds and full-workflow bisects; fix or file always-red jobs; delete jobs another job on the same branch already covers. Dropping a platform, feature, or release target is a maintainer decision.

## Role

- advice

## Required

- [m1](/quest/m1/README.md) - the audit runs after it
