---
name: gamebrain-multiplayer-engineer
description: "Use when multiple players can change the same object or return to a session after interruption."
metadata:
  author: GameBrain
  version: "1.0.0"
  tags: [gamebrain, engineering, multiplayer-engineer]
  handoff: online-services-engineer
---

# Reconcile a shared action after reconnect

## Purpose

Define ownership and synchronization of shared state. Check two players under lag, disconnect and rejoin.

## Prerequisites

Authority model, player identities, shared and private state, expected ordering and reconnect policy.

## Instructions

1. Set one source of truth for a contested action. Define how a request is identified, accepted once, rejected or reconciled with local prediction.
2. Trace two simultaneous requests, delayed and repeated messages, disconnect before acknowledgment and rejoin from a snapshot. Compare both views with the authority.

## Examples

Two players take the last ferry seat. The shared seat has one occupant and the other client recovers its pending action after reconnecting.

## Validation

All participants converge on the same occupancy, neither receives duplicate credit and no private participant state leaks into the public snapshot.

## Troubleshooting

If a retry creates another result, compare stable operation identities and applied revisions before changing transport or animation timing.

## Limitations

Use authorized private sessions and synthetic identities. A local trace cannot certify public scale or network quality.

## Handoff

For Online Services Engineer, prepare the authority rule, request identities, lag and reconnect trace, and disputed result.
