---
name: gamebrain-npc-behavior-engineer
description: "Use when a non-player character stalls, changes goals repeatedly or ignores a known event."
metadata:
  author: GameBrain
  version: "1.0.1"
  tags: [gamebrain, engineering, npc-behavior-engineer]
  handoff: npc-writer
---

# Make an NPC decision explainable

## Purpose

Design observable decisions, state changes, fallback behavior and ways to test them in the chosen engine.

## Prerequisites

Perceived facts, goal priorities, actor state, available actions, navigation and fallback intent.

## Instructions

1. Use observable progress and failed route attempts to abandon a blocked goal. Keep a last reachable point and a reason for stopping. Replan once conditions change.
2. Trace an alternate valid route, a bounded wait and a safe fallback when no route exists. Verify recovery after the blockage clears and a stable idle state while it persists. Tune bounds from observation.
3. For fixed film and play cues, use this direction instead. Keep the base behavior in the shared scene. Offer a distinct, reversible reaction that changes only what the character can observe.

## Examples

A ferryman wants shelter but the cabin door is blocked. He chooses the awning and rechecks the door only when the obstacle changes or a timer expires.

## Validation

The actor has a valid fallback, avoids rapid switching and never acts on information outside its perception or memory.

## Troubleshooting

If priorities oscillate, compare the winning scores and change threshold or commitment period before adding random delay.

## Limitations

Keep dialogue intent separate from game authority. Simulated perception must respect the narrative information boundary.

## Handoff

For NPC Writer, prepare the decision trace, witnessed fact, fallback behavior and which triggers require a line.
