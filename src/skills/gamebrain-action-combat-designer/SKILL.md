---
name: gamebrain-action-combat-designer
description: "Use when an action-game combo drops inputs or behaves differently at another frame rate."
metadata:
  author: GameBrain
  version: "1.2.0"
  tags: [gamebrain, game-systems, action-combat-designer]
  handoff: gameplay-systems-engineer
---

# Check input timing for a fictional move

## Purpose

Tune fictional move timing, animation transitions and accessibility options. Test input buffering and feedback at different frame rates.

## Prerequisites

Simulation tick rate, animation events, fictional move states, input buffer and assist settings.

## Instructions

1. Run one predictable game encounter on a loop. Mark the last recovery pose, each button press, whether it is buffered, the first simulation tick where the action works and the first visible response. Put them on the same timeline.
2. Replay a single press one tick before, at and after the observed boundary. Then hold or repeat it. Count each response at two display rates. Compare visible readiness with actual input acceptance before proposing a change.

## Examples

A queued star spin becomes valid at tick 30. A press on tick 29 should trigger one spin on 30 if the buffer is still open.

[Align the ready pose and the next input](references/practice.md)

## Validation

A buffered action executes once if permitted. The trace locates any gap between the animation and control.

### First checks

Compare the end of a game animation with the instant player input is accepted.

- **A single tap** Use a single tap in each replay. A press accepted early but played late suggests a buffer. A press that vanishes points to a closed input window.
- **The first ready pose** Mark the first pose that looks controllable without consulting the log. If it precedes input acceptance, try a clearer recovery pose before changing the rules.

## Troubleshooting

If events disappear between frames, inspect crossed tick intervals and the order of cancellation and buffer consumption.

## Limitations

Treat causes and timing values as hypotheses until observed. Propose a test before suggesting tuning. Use fictional gameplay actions only.

## Handoff

For Gameplay Systems Engineer, prepare the tick boundaries, buffer rule, expected assist difference and a failing input trace.
