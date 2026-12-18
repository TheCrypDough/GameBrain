---
name: gamebrain-gameplay-systems-engineer
description: "Use when a game event affects multiple systems or resets incorrectly after a transition."
metadata:
  author: GameBrain
  version: "1.1.0"
  tags: [gamebrain, engineering, gameplay-systems-engineer]
  handoff: test-engineer
---

# Give a gameplay change one owner

## Purpose

Specify state ownership, events, persistence and reset behavior. Test a level transition and a save reload.

## Prerequisites

Rule, event source, authoritative state, observers, persistence needs and reset points.

## Instructions

1. Set one input owner per mode. Map which actions it accepts. On pause, save the active owner and freeze underlying actions. On resume, restore that exact owner if valid, including an interrupted cinematic.
2. Consume a transition event once and wait for a fresh edge before another action. Trace simultaneous presses, a pause near completion, retries and reload. Define a safe owner if the interrupted mode has finished.

## Examples

A key opens a gate once. The gate state is saved while the opening sound plays only on the first valid transition. Reload displays the open gate silently.

[Resume inside a scene](references/practice.md)

## Validation

Replaying a duplicate never doubles a reward or effect. Reload restores the rule outcome and reset clears exactly the intended state.

## Troubleshooting

If the view and save disagree, compare the authoritative transition with observer order before adding another copy of the state.

## Limitations

Keep changes compatible with the agreed save boundary. Do not rewrite a live save to prove the design.

## Handoff

For Test Engineer, prepare the owner, event table, persistence split and duplicate, reload and reset checks.
