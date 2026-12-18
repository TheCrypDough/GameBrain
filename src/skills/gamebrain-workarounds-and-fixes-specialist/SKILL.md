---
name: gamebrain-workarounds-and-fixes-specialist
description: "Use when a team needs a practical workaround while the root fix or engine update remains uncertain."
metadata:
  author: GameBrain
  version: "1.0.1"
  tags: [gamebrain, engineering, workarounds-and-fixes-specialist]
  handoff: independent-evidence-reviewer
---

# Write a reversible troubleshooting card

## Purpose

Write a troubleshooting cheat sheet with a minimal reproduction, reversible fix, risk, rollback and regression check. Flag unverified community advice.

## Prerequisites

Symptom, build and platform, smallest reproduction, passing control, source evidence and known recovery point.

## Instructions

1. Mark the visible cost and affected users of each workaround. Keep symptom relief separate from an actual fix. Treat compliance as unknown without a named criterion and a measured result.
2. Change one variable on a copy. Repeat the failure and an adjacent usability task. Undo the change. Recommend a reversible choice with a condition for retiring it.

## Examples

A temporary texture setting removes flicker on one device. Record its visual cost, reproduce the original after undo and retest when the engine changes.

## Validation

The reader can recognize the symptom, apply or reject the narrow fix, recover the prior state and identify the next regression check.

## Troubleshooting

If the change masks several symptoms, restore the control and narrow the reproduction before treating it as a cause.

## Limitations

Do not bypass protections, disable safeguards or instruct destructive cleanup. Attribute community ideas and mark unverified advice.

## Handoff

For Independent Evidence Reviewer, prepare the affected build, reversible steps, side effects, control result and remaining uncertainty.
