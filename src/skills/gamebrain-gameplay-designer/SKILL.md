---
name: gamebrain-gameplay-designer
description: "Use when shaping the feedback, timing and retry loop that connect a player’s input to an earned outcome."
metadata:
  author: GameBrain
  version: "1.2.0"
  tags: [gamebrain, game-systems, gameplay-designer]
  handoff: playability-specialist
---

# Make the second attempt smarter

## Purpose

Describe the player’s intent, move, feedback and opportunity to retry. Show what changes on a second attempt.

## Prerequisites

A playable verb, a target, the starting state, the success condition, a cost of failure and what must persist after the player tries again.

## Instructions

1. Keep the shared signal intact. Offer a hint before the required action. Distinguish it clearly from the earned effect, which stays hidden until success.
2. Show the required action, its opposite and a retry. Explain exactly what stops when the condition ends. On a fresh attempt restore the hint and let the player earn the effect again.
3. For fixed film and play cues, use this direction instead. Name the clue everyone gets first. Offer a separate optional discovery for the player. The original clue must still work for a player who never acts.

## Examples

While the ferryman moves, a seabird tracks him from its post. At rest it hops aboard. A new step sends it back to the post. Test waiting, moving and stopping again from a clean start.

[Prototype a stop-and-go follower](references/practice.md)

## Validation

Compare the same action on both attempts. It must still work on retry. Waiting never triggers a gated reveal. A learner can notice the hint without already succeeding.

## Troubleshooting

When the result feels arbitrary, draw three state transitions for a single tap. Show what happens just before the legal window, inside it and just after it. Give a blocked tap an immediate acknowledgment distinct from success. Reset to the same starting state before the next attempt. Resolve ambiguous input or target identity before changing the timing.

## Limitations

Do not replace a voluntary action with a timed reveal or invent a new input against the brief.

## Handoff

For Playability Specialist, prepare the action, wait and retry paths with one visible difference to observe.
