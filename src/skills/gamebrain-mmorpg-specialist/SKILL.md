---
name: gamebrain-mmorpg-specialist
description: "Use when a persistent role-playing activity should work for groups, late joiners and solo players."
metadata:
  author: GameBrain
  version: "1.1.0"
  tags: [gamebrain, game-systems, mmorpg-specialist]
  handoff: multiplayer-engineer
---

# Balance a shared loop across schedules

## Purpose

Design a persistent multiplayer role-playing loop for groups and solo players. Check progression fairness across different schedules.

## Prerequisites

Session lengths, group sizes, shared objective, reward rules, resets and reconnection constraints.

## Instructions

1. Use a separate completion record for each eligible participant. A disconnect after completion leaves credit intact. Identify one grant by event occurrence and participant so retries cannot create another.
2. Reconcile pending and delivered awards after reconnect. Show the final result for every member, including one who returns twice. Compare solo entry, organized groups and reset boundaries.

## Examples

Residents restore a floating garden together. Short visits earn seed credit while the public bloom happens once for everyone.

[Reconcile a shared event after a disconnect](references/practice.md)

## Validation

Late arrival and disconnection have explicit recovery rules. Equal contributions earn comparable progress without repeated payout.

## Troubleshooting

If one schedule dominates, compare progress per active minute and replace a mandatory appointment with an alternate contribution window.

## Limitations

Simulated participation is an estimate. Capacity, fairness and persistence need separate evidence.

## Handoff

For Multiplayer Engineer, prepare the membership and reward lifecycle, reset edge cases and fairness comparison.
