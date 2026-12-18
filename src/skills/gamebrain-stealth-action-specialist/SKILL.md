---
name: gamebrain-stealth-action-specialist
description: "Use when a stealth encounter exposes a hidden character or a guard searches after losing contact."
metadata:
  author: GameBrain
  version: "1.3.0"
  tags: [gamebrain, game-systems, stealth-action-specialist]
  handoff: npc-behavior-engineer
---

# Make a fictional alert state teachable

## Purpose

Design an original stealth game loop using fictional character states and visual feedback. Check that players can learn from a failed attempt.

## Prerequisites

Fictional world rule, available player actions, character states and allowed retry points.

## Instructions

1. Keep a record of the last event the character perceived, with place, time and confidence. When contact breaks, investigate that place. Search briefly, let confidence fall and return to routine. Leave exact duration for tuning.
2. Compare a silent change behind cover with a genuinely fresh sound or sighting. Only the new evidence can move the search. Give the player an observable reaction at each stage.

## Examples

A library spirit wakes when glowing words overlap. Its paper crown unfolds one leaf at a time, then folds again as the words drift apart.

[Keep a search honest behind cover](references/practice.md)

## Validation

With no further evidence the character searches the old location, then gives up. It cannot track an unseen player.

### First checks

Keep a game observer searching after lost contact without tracking unseen movement.

- **A silent detour** Replay two different hidden paths after the same noise. The guard should look toward the same remembered point, check it and relax in the same order.
- **A fresh clue** Repeat the hidden route with a new audible event. Turn the guard toward that new source only when it can be perceived. Signal the change in posture.

### Related situation

Find out how a sentry detects a concealed player behind cover.

1. Replay the same positions and actions. Log the first change from idle to alert, the triggering sense, stimulus position and last confirmed sighting. Check the sight trace from the observer’s eyes against actual occluders.
2. Repeat with sound events muted at their source, then allow a noise behind cover. A noise can direct a search to its origin. Require independent visual evidence before aiming at the hidden character.

- **Blocked sight** Keep the actor silent. Compare the same sight test with the barrier open and shut. Inspect which surface blocks the trace.
- **Sound location** Make a noise away from the hidden player. Compare the investigation target with the place the sound actually came from.

## Troubleshooting

If discovery seems instant, replay state changes beside the character animation and extend the missing warning beat.

## Limitations

Stay with imaginary game rules and feedback. Avoid real-world evasion methods or borrowed characters and scenes.

## Handoff

For NPC Behavior Engineer, prepare the state transitions, visible warning and a retry that demonstrates learning.
