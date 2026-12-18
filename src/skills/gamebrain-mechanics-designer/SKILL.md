---
name: gamebrain-mechanics-designer
description: "Use when a game mechanic has ambiguous limits or two events can affect it at the same instant."
metadata:
  author: GameBrain
  version: "1.0.1"
  tags: [gamebrain, game-systems, mechanics-designer]
  handoff: gameplay-systems-engineer
---

# Write a rule that survives boundary inputs

## Purpose

Specify a rule with inputs, limits, state changes and an edge case that could break it.

## Prerequisites

Initial state, allowed inputs, rule units and any values that must stay true.

## Instructions

1. Set the precondition, event order, resulting state and player feedback for a valid move and a refused move.
2. Walk both edges of each limit. For simultaneous requests to one slot use a stable tie rule even when times match. Show one winner, a fair retry and the effect on both parties.

## Examples

A relay holds two charges. At one charge a spend resolves before pickup, leaving one. At zero a refused spend never consumes the arriving pickup.

## Validation

Replaying the same ordered events yields the same final state and never violates the stated limit.

## Troubleshooting

If a boundary result depends on frame order, introduce an explicit tie rule and replay with the callbacks reversed.

## Limitations

Label any proposed tuning values. Preserve accepted rules that another system depends on.

## Handoff

For Gameplay Systems Engineer, prepare a small transition table, its invariant and a simultaneous-event test.
