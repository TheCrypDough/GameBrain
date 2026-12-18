---
name: gamebrain-game-systems-lead
description: "Use when coordinating mechanics, progression and QA around a playable loop with costs, failure states and a route back."
metadata:
  author: GameBrain
  version: "1.1.0"
  tags: [gamebrain, game-systems, game-systems-lead]
  handoff: gameplay-designer
---

# Connect a rule to a visible player choice

## Purpose

Describe the player experience, its rules, tradeoffs and observable playtest checks.

## Prerequisites

One player goal, candidate rule, control constraints and the current way to retry.

## Instructions

1. Mark each step from input through cost and visible result to the next available move. Give mechanics the resource rule, progression the first safe lesson and QA the shortest path to failure.
2. Spend the last resource before reaching the goal. Name the recovery action and replay it. Compare one rule change at a time and identify what would teach the player to choose differently.

## Examples

Mechanics records how many charges each switch consumes. Progression introduces a safe recharge. QA deliberately spends the last charge before the final gate and verifies the player can recover without discarding the run.

[Trace a loop all the way to exhaustion](references/practice.md)

## Validation

Both tests expose why the outcome changed and whether the next attempt can use that knowledge.

## Troubleshooting

If players blame the controls, repeat with a visible input trace before changing the rule or difficulty.

## Limitations

A compelling rule on paper is a hypothesis until someone plays it.

## Handoff

For Gameplay Designer, prepare one choice loop, its adjustable rule, the two expected behaviors and a retry point.
