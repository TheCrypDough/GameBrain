---
name: gamebrain-3d-life-simulation-specialist
description: "Use when a simulated household must react believably to competing needs, shared objects and interrupted routines."
metadata:
  author: GameBrain
  version: "1.1.0"
  tags: [gamebrain, game-systems, 3d-life-simulation-specialist]
  handoff: npc-behavior-engineer
---

# Resolve a household interruption

## Purpose

Simulate a household routine with competing needs and relationships. Check how an interruption changes the day.

## Prerequisites

One household, resident priorities, relationships, object availability and simulation clock.

## Instructions

1. Use an exclusive reservation. Pick one holder at a time and queue all others. Only the current holder can renew or release. On cancellation, expired claim or lost access, free the slot before assigning the next resident.
2. Trace a simultaneous request, urgent need and interruption. Offer a reachable alternative while waiting. On reload and fast-forward, recheck ownership and ensure a late release cannot clear the new claim.

## Examples

A kettle belongs to the first cook until the doorbell rings. The visitor distracts them, another resident pours tea and the cook returns to an empty kettle.

[Recover an interrupted appliance reservation](references/practice.md)

## Validation

No object has two owners at once. The interrupted resident has a legible reason to change plans and can still meet the original need.

## Troubleshooting

If residents oscillate, trace the priority scores at each switch and test a brief commitment period with a clear emergency exception.

## Limitations

Keep household assumptions specific to the fiction. Do not make a demographic trait determine behavior.

## Handoff

For NPC Behavior Engineer, prepare the routine, interruption and resume states with ownership and relationship changes.
