---
name: gamebrain-npc-behavior-engineer
description: "Use when an NPC repeats an unreachable goal, needs a route fallback or competes for a single available object or job."
metadata:
  author: GameBrain
  version: "1.3.0"
  tags: [gamebrain, engineering, npc-behavior-engineer]
  handoff: npc-writer
---

# Make an NPC decision explainable

## Purpose

Design observable decisions, state changes, fallback behavior and ways to test them in the chosen engine.

## Prerequisites

Perceived facts, goal priorities, actor state, available actions, navigation and fallback intent.

## Instructions

1. Track remaining path distance toward the perceived goal across successive movement attempts. If progress stops, flag the blocked link and leave the approach state once. Walk to a reachable waiting spot or stop safely in place.
2. Stay there during a persistent block. Only replan after an observable change and a fresh path query shows the link is traversable. Recheck from the current position. A timer can schedule a query but cannot clear the block.
3. For fixed film and play cues, use this direction instead. Keep the base behavior in the shared scene. Offer a distinct, reversible reaction that changes only what the character can observe.

## Examples

A trolley blocks the porter’s path. After a bounded attempt the porter waits at the last reachable point and sets down the luggage. Replan only when the trolley moves or a new path becomes reachable.

[Make a porter recover when the route is blocked](references/practice.md)

## Validation

Log state changes during a lasting obstruction and after removal. Look for a single fallback, no jumps or rapid retries and one recovery after confirmed clearance.

### First checks

Recover a simulated character from repeated failed navigation.

- **The persistent block** Keep the route blocked through several checks. Verify the waiting animation continues without restarting the approach. Open the route and look for a single new path.
- **A reachable fallback** Try a nearby waiting point. Close that point too and check that the character can wait safely in place until a route becomes available.

### Related situation

Resolve two characters claiming the same object or a task left reserved by a departing actor.

1. Give each interaction a unique claim. Have one authority grant a free slot to one actor before use or pickup. Log the tick, actor, grant and release. The other actor should wait or choose a different task.
2. On interruption release only the matching claim. Replay simultaneous requests in both orders. Check for one owner, one visible result and a clean handover, even if an old completion arrives late.

- **Competing requests** Start two candidates on one free slot in the same tick. Compare the winning claim with the animation and both inventories.
- **A cancelled job** Interrupt the owner. Let a second actor take over. Deliver the old release again and check the new actor keeps control.

## Troubleshooting

If priorities oscillate, compare the winning scores and change threshold or commitment period before adding random delay.

## Limitations

Keep dialogue intent separate from game authority. Simulated perception must respect the narrative information boundary.

## Handoff

For NPC Writer, prepare the decision trace, witnessed fact, fallback behavior and which triggers require a line.
