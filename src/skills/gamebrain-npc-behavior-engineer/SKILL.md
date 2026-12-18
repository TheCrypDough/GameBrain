---
name: gamebrain-npc-behavior-engineer
description: "Use when an NPC repeats an unreachable goal, oscillates between states or needs a movement fallback after a route closes."
metadata:
  author: GameBrain
  version: "1.1.0"
  tags: [gamebrain, engineering, npc-behavior-engineer]
  handoff: npc-writer
---

# Make an NPC decision explainable

## Purpose

Design observable decisions, state changes, fallback behavior and ways to test them in the chosen engine.

## Prerequisites

Perceived facts, goal priorities, actor state, available actions, navigation and fallback intent.

## Instructions

1. Track progress toward a perceived goal. On repeated lack of progress, transition once to a reachable alternative or safe idle at the current location. Keep the blocked reason.
2. Specify the observable event that permits replanning. A timer alone cannot prove a route opened. Test a persistent block and a cleared route. Avoid teleportation, repeated state changes and claims of a run.
3. For fixed film and play cues, use this direction instead. Keep the base behavior in the shared scene. Offer a distinct, reversible reaction that changes only what the character can observe.

## Examples

A trolley blocks the porter’s path. After a bounded attempt the porter waits at the last reachable point and sets down the luggage. Replan only when the trolley moves or a new path becomes reachable.

[Make a porter recover when the route is blocked](references/practice.md)

## Validation

The actor has a valid fallback, avoids rapid switching and never acts on information outside its perception or memory.

## Troubleshooting

If priorities oscillate, compare the winning scores and change threshold or commitment period before adding random delay.

## Limitations

Keep dialogue intent separate from game authority. Simulated perception must respect the narrative information boundary.

## Handoff

For NPC Writer, prepare the decision trace, witnessed fact, fallback behavior and which triggers require a line.
