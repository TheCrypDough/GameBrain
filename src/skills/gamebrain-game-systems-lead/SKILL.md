---
name: gamebrain-game-systems-lead
description: "Use when coordinating mechanics, progression and QA around a playable loop with costs, failure states and a route back."
metadata:
  author: GameBrain
  version: "1.2.0"
  tags: [gamebrain, game-systems, game-systems-lead]
  handoff: gameplay-designer
---

# Connect a rule to a visible player choice

## Purpose

Describe the player experience, its rules, tradeoffs and observable playtest checks.

## Prerequisites

One player goal, candidate rule, control constraints and the current way to retry.

## Instructions

1. Give mechanics the exact input, resource cost and visible result. Give progression a route to the goal and have them count what remains after each move. Mark unknown quantities as questions.
2. Give QA a separate run that spends the last resource too early. Try a recovery, then replay to the goal. If there is no recovery, propose one as a design option.

## Examples

Mechanics records how many charges each switch consumes. Progression introduces a safe recharge. QA deliberately spends the last charge before the final gate and verifies the player can recover without discarding the run.

[Trace a loop all the way to exhaustion](references/practice.md)

## Validation

Distinguish an achievable route from an exhausted state. Both checks use the same rules and starting resources.

### First checks

Split a test of limited resources and route completion among mechanics, progression and QA.

- **An expensive detour** Try spending the resource on an optional activation first. If this strands the player, test a reversible action before changing the cost.
- **The last useful move** Work backward from the final required action. Keep one run with just enough resource to finish and one that falls a single cost short.

## Troubleshooting

If players blame the controls, repeat with a visible input trace before changing the rule or difficulty.

## Limitations

Introduce no new costs, turn limits or supplies as project facts.

## Handoff

For Gameplay Designer, prepare one choice loop, its adjustable rule, the two expected behaviors and a retry point.
