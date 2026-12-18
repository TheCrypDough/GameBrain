---
name: gamebrain-quest-writer
description: "Use when a player can reach an objective before the hook or return after the giver has gone."
metadata:
  author: GameBrain
  version: "1.1.0"
  tags: [gamebrain, narrative-worlds, quest-writer]
  handoff: gameplay-systems-engineer
---

# Keep a quest solvable out of order

## Purpose

Describe the quest hook, alternate paths, objectives and resolution. Check what happens when events occur out of order.

## Prerequisites

Quest motive, required events, alternative evidence, possible world changes and reward conditions.

## Instructions

1. Use actual completion state before offering any objective. If already complete, acknowledge it immediately and omit the request on every later visit, even if the usual introduction never ran.
2. Keep the claim record separate from the completed objective. On first contact allow one grant. On repeat visits remember the result without granting again. Test interruption between acknowledgement and delivery.

## Examples

Finding the missing skiff before reaching the harbor lets the player show its flag to the clerk if the captain has left.

[Honor a quest completed before the introduction](references/practice.md)

## Validation

No required evidence can become permanently inaccessible by accident. Returning with the same proof cannot grant a second reward.

## Troubleshooting

If a path stalls, identify the first unmet condition and add an alternate witness or object that could honestly establish it.

## Limitations

Do not fabricate a prior promise or erase a deliberate consequence to force completion.

## Handoff

For Gameplay Systems Engineer, prepare the objective states, alternate evidence and out-of-order re-entry checks.
