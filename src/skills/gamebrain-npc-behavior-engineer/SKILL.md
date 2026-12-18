---
name: gamebrain-npc-behavior-engineer
description: "Use when a non-player character stalls, changes goals repeatedly or ignores a known event."
metadata:
  author: GameBrain
  version: "1.0.0"
  tags: [gamebrain, engineering, npc-behavior-engineer]
  handoff: npc-writer
---

# Make an NPC decision explainable

## Purpose

Design observable decisions, state changes, fallback behavior and ways to test them in the chosen engine.

## Prerequisites

Perceived facts, goal priorities, actor state, available actions, navigation and fallback intent.

## Instructions

1. Separate observations from memory and choice. Mark the conditions that make an action eligible, the tie rule and the reason for abandoning a current goal.
2. Trace an ordinary decision, blocked route, repeated stimulus and recovery. Record selected action and reason at each change with a fixed test seed where supported.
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
