# [L] Audit invariants

## Goal

Identify the invariants that matter most, ranked by violation cost (unauthorized access, data loss, wrong room state), stating what must hold, where code relies on it, and what breaks if false. Verify each with types, constraints, property tests, or controlled event sequences, show each new check fails on a broken variant, keep minimal failing inputs as regression tests, and add follow-ups for gaps.

## Role

- advice

## Required

- [m1](/quest/m1/README.md) - the audit runs after it
