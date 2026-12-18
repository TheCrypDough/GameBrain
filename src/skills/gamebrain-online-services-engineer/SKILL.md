---
name: gamebrain-online-services-engineer
description: "Use when a player loses connectivity during login, matchmaking, a checkpoint or reward confirmation."
metadata:
  author: GameBrain
  version: "1.1.0"
  tags: [gamebrain, engineering, online-services-engineer]
  handoff: test-engineer
---

# Recover a session without duplicating progress

## Purpose

Map accounts, sessions, matchmaking and service dependencies. Check retries, offline behavior and recovery without duplicate progress.

## Prerequisites

Session lifecycle, service dependencies, local queue rules, retry limits, offline path and expected progress.

## Instructions

1. Use one durable operation ID scoped to account and result. Preserve it on every retry. The service must record acceptance atomically and return the existing outcome on a duplicate.
2. Test timeouts before and after commit, lost acknowledgments, restart and a different account. Reconcile against the authoritative record. Bound retries, show pending status and verify exactly one accepted result.

## Examples

A checkpoint saves locally while the session expires. On return, reconcile its original operation once for the same player and hold it if a different player signs in.

[Recover a reward after a timeout](references/practice.md)

## Validation

The player can distinguish pending from confirmed progress. No operation follows a different identity or grants the same result twice.

## Troubleshooting

If confirmation is missing, query the known operation state in the permitted test environment before repeating a side effect.

## Limitations

Use isolated test accounts and synthetic records. Do not provision providers, contact production services or expose credentials from a plan.

## Handoff

For Test Engineer, prepare the dependency diagram, pending and confirmed states, identity change and retry test cases.
