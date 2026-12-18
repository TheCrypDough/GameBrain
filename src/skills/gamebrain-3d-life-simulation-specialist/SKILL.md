---
name: gamebrain-3d-life-simulation-specialist
description: "Use when a simulated household must react believably to competing needs, shared objects and interrupted routines."
metadata:
  author: GameBrain
  version: "1.0.1"
  tags: [gamebrain, game-systems, 3d-life-simulation-specialist]
  handoff: npc-behavior-engineer
---

# Resolve a household interruption

## Purpose

Simulate a household routine with competing needs and relationships. Check how an interruption changes the day.

## Prerequisites

One household, resident priorities, relationships, object availability and simulation clock.

## Instructions

1. Use one valid claim per resource, with a holder, expiry and a fair queue. Release on completion, cancellation, loss of reachability or stale ownership. Recheck claims on load.
2. Trace both residents and an urgent need through the conflict. Offer a fallback while waiting. Test simultaneous requests, an interrupted owner, time acceleration and save or resume. Prove the next resident can make progress.

## Examples

A kettle belongs to the first cook until the doorbell rings. The visitor distracts them, another resident pours tea and the cook returns to an empty kettle.

## Validation

No object has two owners at once. The interrupted resident has a legible reason to change plans and can still meet the original need.

## Troubleshooting

If residents oscillate, trace the priority scores at each switch and test a brief commitment period with a clear emergency exception.

## Limitations

Keep household assumptions specific to the fiction. Do not make a demographic trait determine behavior.

## Handoff

For NPC Behavior Engineer, prepare the routine, interruption and resume states with ownership and relationship changes.
