---
name: gamebrain-mechanics-designer
description: "Use when a game mechanic has ambiguous limits or two events can affect it at the same instant."
metadata:
  author: GameBrain
  version: "1.2.0"
  tags: [gamebrain, game-systems, mechanics-designer]
  handoff: gameplay-systems-engineer
---

# Write a rule that survives boundary inputs

## Purpose

Specify a rule with inputs, limits, state changes and an edge case that could break it.

## Prerequisites

Initial state, allowed inputs, rule units and any values that must stay true.

## Instructions

1. Use a single batch for simultaneous requests. Serve the existing queue first. Order newcomers by stable IDs starting at the saved rotating priority, wrapping at the end. Ignore packet order and duplicate claims. Grant only the available capacity.
2. Save the remaining queue and move priority past the last winner. Show who got in and who is next. Replay reversed delivery, another tie and a cancellation. Check for one winner per free slot and no starvation.

## Examples

A relay holds two charges. At one charge a spend resolves before pickup, leaving one. At zero a refused spend never consumes the arriving pickup.

[Give a tied request a fair second chance](references/practice.md)

## Validation

Replaying the same ordered events yields the same final state and never violates the stated limit.

### First checks

Resolve simultaneous claims on limited capacity fairly with a deterministic tie rule.

- **Replay order** Log the tied IDs and saved priority. Replay the tick with shuffled arrivals. Both the winner and the next priority must match.
- **Repeated contention** Keep all claimants eligible across successive openings. Move each served ID to the back and verify each waiting claimant gets a turn before a repeat.

## Troubleshooting

If a boundary result depends on frame order, introduce an explicit tie rule and replay with the callbacks reversed.

## Limitations

Label any proposed tuning values. Preserve accepted rules that another system depends on.

## Handoff

For Gameplay Systems Engineer, prepare a small transition table, its invariant and a simultaneous-event test.
