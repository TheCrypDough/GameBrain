---
name: gamebrain-quest-writer
description: "Use when a player can reach an objective before the hook or return after the giver has gone."
metadata:
  author: GameBrain
  version: "1.2.0"
  tags: [gamebrain, narrative-worlds, quest-writer]
  handoff: gameplay-systems-engineer
---

# Keep a quest solvable out of order

## Purpose

Describe the quest hook, alternate paths, objectives and resolution. Check what happens when events occur out of order.

## Prerequisites

Quest motive, required events, alternative evidence, possible world changes and reward conditions.

## Instructions

1. Start with the world as the player left it. Check the objective before offering a job. When it is already done, have the character acknowledge that outcome on first meeting. Skip the original task and any repeated transfer.
2. Keep separate records for completion and reward collection. Deliver any earned reward once, persist its claim and remember the result on later visits. Reopen between visits and retry an interrupted claim.

## Examples

Finding the missing skiff before reaching the harbor lets the player show its flag to the clerk if the captain has left.

[Honor a quest completed before the introduction](references/practice.md)

## Validation

A player who did the work early receives credit without being asked to do it again. Repeated visits cannot pay twice.

### First checks

Handle an objective already completed before the quest giver’s first conversation.

- **The first meeting** Arrive with the objective already complete and the reward unclaimed. The first line should recognize the deed. Leave before collecting and return to claim it once.
- **The second visit** Reload immediately after collection. Look for a new acknowledgment of the consequence with no fresh request, item removal or repeated reward.

## Troubleshooting

If a path stalls, identify the first unmet condition and add an alternate witness or object that could honestly establish it.

## Limitations

Do not fabricate a prior promise or erase a deliberate consequence to force completion.

## Handoff

For Gameplay Systems Engineer, prepare the objective states, alternate evidence and out-of-order re-entry checks.
