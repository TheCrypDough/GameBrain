---
name: gamebrain-3d-life-simulation-specialist
description: "Use when a simulated household must react believably to competing needs, shared objects and interrupted routines."
metadata:
  author: GameBrain
  version: "1.2.0"
  tags: [gamebrain, game-systems, 3d-life-simulation-specialist]
  handoff: npc-behavior-engineer
---

# Resolve a household interruption

## Purpose

Simulate a household routine with competing needs and relationships. Check how an interruption changes the day.

## Prerequisites

One household, resident priorities, relationships, object availability and simulation clock.

## Instructions

1. Keep one active reservation per household object. Give it an owner, a claim ID and a progress check. Cancel an abandoned or expired claim by that ID before assigning the next resident. Ignore a late release from the old owner.
2. Use urgency and waiting time to serve the queue fairly. Offer another reachable way to meet the need. Rehearse an interruption, a simultaneous request and a reload with one free slot.

## Examples

A kettle belongs to the first cook until the doorbell rings. The visitor distracts them, another resident pours tea and the cook returns to an empty kettle.

[Recover an interrupted appliance reservation](references/practice.md)

## Validation

A stalled owner loses the claim. A waiting resident gets a turn or meets the need another way. No one silently bypasses the queue.

### First checks

Recover a stalled reservation on a shared object in a household simulation.

- **An abandoned claim** Interrupt the current user halfway to the object. Reassign only after the old claim ends, then deliver its late cancellation and check the new owner stays booked.
- **An urgent need** Hold the object with a legitimate user. Give the urgent resident a reachable substitute or the next safe opening. Check that older requests still progress.

## Troubleshooting

If residents oscillate, trace the priority scores at each switch and test a brief commitment period with a clear emergency exception.

## Limitations

Keep household assumptions specific to the fiction. Do not make a demographic trait determine behavior.

## Handoff

For NPC Behavior Engineer, prepare the routine, interruption and resume states with ownership and relationship changes.
