---
name: gamebrain-gameplay-systems-engineer
description: "Use when a game event affects multiple systems or resets incorrectly after a transition."
metadata:
  author: GameBrain
  version: "1.0.0"
  tags: [gamebrain, engineering, gameplay-systems-engineer]
  handoff: test-engineer
---

# Give a gameplay change one owner

## Purpose

Specify state ownership, events, persistence and reset behavior. Test a level transition and a save reload.

## Prerequisites

Rule, event source, authoritative state, observers, persistence needs and reset points.

## Instructions

1. Assign one writer to the state. Set preconditions, event order, refusal behavior and the information observers receive after a valid change.
2. Trace a normal event, duplicate event, level transition, save and reload, then a clean restart. Distinguish stored facts from derived presentation.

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
