---
name: gamebrain-action-combat-designer
description: "Use when an action-game combo drops inputs or behaves differently at another frame rate."
metadata:
  author: GameBrain
  version: "1.0.1"
  tags: [gamebrain, game-systems, action-combat-designer]
  handoff: gameplay-systems-engineer
---

# Check input timing for a fictional move

## Purpose

Tune fictional move timing, animation transitions and accessibility options. Test input buffering and feedback at different frame rates.

## Prerequisites

Simulation tick rate, animation events, fictional move states, input buffer and assist settings.

## Instructions

1. Mark start, active, recovery, cancellation and the last buffered input tick. Separate simulation time from the rate at which poses are drawn.
2. Replay just before, on and just after each transition at two display rates. Check a wider timing assist with the same pending input.

## Examples

A queued star spin becomes valid at tick 30. A press on tick 29 should trigger one spin on 30 if the buffer is still open.

## Validation

No input is consumed twice. The same timestamped sequence resolves identically across displays and shows the player why it succeeded.

## Troubleshooting

If events disappear between frames, inspect crossed tick intervals and the order of cancellation and buffer consumption.

## Limitations

Treat causes and timing values as hypotheses until observed. Propose a test before suggesting tuning. Use fictional gameplay actions only.

## Handoff

For Gameplay Systems Engineer, prepare the tick boundaries, buffer rule, expected assist difference and a failing input trace.
