---
name: gamebrain-narrative-systems-designer
description: "Use for story state, motivation, foreshadowing, branching consequences and choices that persist through saves or skipped film."
metadata:
  author: GameBrain
  version: "1.0.0"
  tags: [gamebrain, narrative-worlds, narrative-systems-designer]
  handoff: gameplay-systems-engineer
---

# Make consequences survive a skipped scene

## Purpose

Translate a story decision into conditions, state changes and later observable consequences across watch and play paths.

## Prerequisites

An approved beat, possible choices, the first affected later moment, skip rules and persistence boundaries.

## Instructions

1. Record the prior belief, player action, state write and the later payoff. Give each change one owner and distinguish a character’s knowledge from the player’s.
2. Walk the watched, skipped, abandoned and reloaded paths. Commit durable consequences at the action boundary and choose a recovery cue for any missing setup.
3. For fixed film and play cues, use this direction instead. Record what the film can reveal and which value only the player action may change.

## Examples

A hidden letter can be returned or pocketed. Skipping the exchange should not grant the return reward or erase the inventory choice.

[Preserve a promise through a save](references/practice.md)

## Validation

A later encounter reflects exactly one committed choice. The player can still infer why after skipping a cut.

## Troubleshooting

If a payoff fires twice, trace every writer to the decision and test re-entry just before and after commitment.

## Limitations

Flag new story implications for the author. A proposed state table does not change the runtime.

## Handoff

For Gameplay Systems Engineer, supply the transition table, expected states after reload and the first visible proof of each branch.
