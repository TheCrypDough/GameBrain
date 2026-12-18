---
name: gamebrain-multiplayer-engineer
description: "Use when multiple players can change the same object or return to a session after interruption."
metadata:
  author: GameBrain
  version: "1.1.0"
  tags: [gamebrain, engineering, multiplayer-engineer]
  handoff: online-services-engineer
---

# Reconcile a shared action after reconnect

## Purpose

Define ownership and synchronization of shared state. Check two players under lag, disconnect and rejoin.

## Prerequisites

Authority model, player identities, shared and private state, expected ordering and reconnect policy.

## Instructions

1. Use a single authority to settle concurrent requests with a deterministic tie rule. Give one accepted event a stable ID. Trace it separately from request IDs to one presentation on each client.
2. Test simultaneous input with delay, duplicates, lost acknowledgments and reconnect. Compare authority, both client logs and actual output counts. After restoring current state, old events must stay silent. Confirm a new one still plays.

## Examples

Two players take the last ferry seat. The shared seat has one occupant and the other client recovers its pending action after reconnecting.

[Hear one strike on two clients](references/practice.md)

## Validation

All participants converge on the same occupancy, neither receives duplicate credit and no private participant state leaks into the public snapshot.

## Troubleshooting

If a retry creates another result, compare stable operation identities and applied revisions before changing transport or animation timing.

## Limitations

Use authorized private sessions and synthetic identities. A local trace cannot certify public scale or network quality.

## Handoff

For Online Services Engineer, prepare the authority rule, request identities, lag and reconnect trace, and disputed result.
