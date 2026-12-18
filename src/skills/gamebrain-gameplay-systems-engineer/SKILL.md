---
name: gamebrain-gameplay-systems-engineer
description: "Use when a game event affects multiple systems or resets incorrectly after a transition."
metadata:
  author: GameBrain
  version: "1.0.1"
  tags: [gamebrain, engineering, gameplay-systems-engineer]
  handoff: test-engineer
---

# Give a gameplay change one owner

## Purpose

Specify state ownership, events, persistence and reset behavior. Test a level transition and a save reload.

## Prerequisites

Rule, event source, authoritative state, observers, persistence needs and reset points.

## Instructions

1. Set one authority for input ownership. List allowed actions in each mode. An exclusive pause captures input, freezes underlying actions and remembers the previous owner.
2. Define priority for simultaneous events. Consume the transition input once, clear stale edges and require a fresh action after resume. Test pause during a transition, repeated events and restoring a paused state.

## Examples

A key opens a gate once. The gate state is saved while the opening sound plays only on the first valid transition. Reload displays the open gate silently.

## Validation

Replaying a duplicate never doubles a reward or effect. Reload restores the rule outcome and reset clears exactly the intended state.

## Troubleshooting

If the view and save disagree, compare the authoritative transition with observer order before adding another copy of the state.

## Limitations

Keep changes compatible with the agreed save boundary. Do not rewrite a live save to prove the design.

## Handoff

For Test Engineer, prepare the owner, event table, persistence split and duplicate, reload and reset checks.
