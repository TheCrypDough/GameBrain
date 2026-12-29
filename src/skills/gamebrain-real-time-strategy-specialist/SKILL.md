---
name: gamebrain-real-time-strategy-specialist
description: "Use when a real-time strategy group bunches up, loses an order or strands a unit behind a moving formation."
metadata:
  author: GameBrain
  version: "1.0.0"
  tags: [gamebrain, game-systems, real-time-strategy-specialist]
  handoff: npc-behavior-engineer
---

# Make a squad order legible and interruptible

## Purpose

Turn a selection into a readable order for several units. Preserve control when the group splits, a route closes or a new command interrupts.

## Prerequisites

The selected units, destination, traversable area, order priority and what the commander can see.

## Instructions

1. Issue one order with a visible acknowledgment and a stopping point per unit. Separate a closed route from nearby units avoiding each other.
2. Interrupt one unit mid-move. Show its next target and how it rejoins or reports failure. Say which orders queue, which cancel and how a reservation is released once.

## Examples

Two couriers reach a single-file bridge. Mark the bank for the leading courier and a waiting spot for the other. An urgent recall moves the waiting marker home and cancels the crossing.

[The orchard gate](references/practice.md)

## Validation

Replay the order with an open bridge, an occupied bridge and a closed bridge. Track selection, destination and final spacing for each courier.

## Troubleshooting

If two units claim the same point, assign distinct slots and compare the case where the leader stops early.

## Limitations

A proposed route does not establish crowd capacity, a frame budget or multiplayer synchronization. Request traces for performance claims.

## Handoff

For NPC Behavior Engineer, give one order transition, the unit that can break formation, and the fallback if it cannot catch up.
