---
name: gamebrain-workarounds-and-fixes-specialist
description: "Use when a team needs a practical workaround while the root fix or engine update remains uncertain."
metadata:
  author: GameBrain
  version: "1.2.1"
  tags: [gamebrain, engineering, workarounds-and-fixes-specialist]
  handoff: independent-evidence-reviewer
---

# Write a reversible troubleshooting card

## Purpose

Write a troubleshooting cheat sheet with a minimal reproduction, reversible fix, risk, rollback and regression check. Flag unverified community advice.

## Prerequisites

Symptom, build and platform, smallest reproduction, passing control, source evidence and known recovery point.

## Instructions

1. Record the symptom, setting and task. Keep the cause open. On the affected device compare the original and one reversible change on a copy. Have a player read the UI and perform the task unaided at normal size.
2. Measure the fault. For speed, compare frame times. Replace a lost cue with a shape or ground marker conveying the same information. Hold if either test fails. Restore the original setting and repeat both checks. Retire the workaround once the cause is fixed and verified.

## Examples

A temporary texture setting removes flicker on one device. Record its visual cost, reproduce the original after undo and retest when the engine changes.

[Measure the price of a workaround](references/practice.md)

## Validation

A reader can reproduce the tradeoff and reverse it. Keep acceptance criteria tied to actual needs, with unknown devices and numerical thresholds left open.

### First checks

Decide whether to ship a reversible workaround with an observed usability cost.

- **The required task** Give a player the same decision twice without help. Compare choice and time with and without the visual cue.
- **The rollback** Repeat the affected action after undoing the workaround. A returning symptom with restored usability isolates the tradeoff and gives QA a regression case.

## Troubleshooting

If the change masks several symptoms, restore the control and narrow the reproduction before treating it as a cause.

## Limitations

Do not bypass protections, disable safeguards or instruct destructive cleanup. Attribute community ideas and mark unverified advice.

## Handoff

For Independent Evidence Reviewer, prepare the affected build, reversible steps, side effects, control result and remaining uncertainty.
