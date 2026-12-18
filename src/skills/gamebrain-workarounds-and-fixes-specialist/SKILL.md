---
name: gamebrain-workarounds-and-fixes-specialist
description: "Use when a team needs a practical workaround while the root fix or engine update remains uncertain."
metadata:
  author: GameBrain
  version: "1.2.0"
  tags: [gamebrain, engineering, workarounds-and-fixes-specialist]
  handoff: independent-evidence-reviewer
---

# Write a reversible troubleshooting card

## Purpose

Write a troubleshooting cheat sheet with a minimal reproduction, reversible fix, risk, rollback and regression check. Flag unverified community advice.

## Prerequisites

Symptom, build and platform, smallest reproduction, passing control, source evidence and known recovery point.

## Instructions

1. Treat the relief as a workaround until the cause is known. Record the original setting, symptom and essential task that might suffer. On the affected setup repeat the same task and content first unchanged, then with one adjustment on a copy.
2. Check both the symptom and the cost under ordinary use. If a required task becomes harder to read or complete, hold the change. Restore the original setting and repeat both checks. Retire the workaround once the cause is fixed and verified.

## Examples

A temporary texture setting removes flicker on one device. Record its visual cost, reproduce the original after undo and retest when the engine changes.

[Measure the price of a workaround](references/practice.md)

## Validation

A reader can reproduce the tradeoff and reverse it. Keep acceptance criteria tied to actual needs, with unknown devices and numerical thresholds left open.

### First checks

Decide whether to ship a reversible workaround with an observed usability cost.

- **The required task** Have someone find and use the smallest essential control in both versions without help. A hidden symptom buys little if a required choice becomes unreadable.
- **The rollback** Repeat the affected action after undoing the workaround. A returning symptom with restored usability isolates the tradeoff and gives QA a regression case.

## Troubleshooting

If the change masks several symptoms, restore the control and narrow the reproduction before treating it as a cause.

## Limitations

Do not bypass protections, disable safeguards or instruct destructive cleanup. Attribute community ideas and mark unverified advice.

## Handoff

For Independent Evidence Reviewer, prepare the affected build, reversible steps, side effects, control result and remaining uncertainty.
