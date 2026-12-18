---
name: gamebrain-debugging-specialist
description: "Use when a bug report has a symptom but the cause is uncertain."
metadata:
  author: GameBrain
  version: "1.1.0"
  tags: [gamebrain, engineering, debugging-specialist]
  handoff: workarounds-and-fixes-specialist
---

# Choose the test that separates two causes

## Purpose

Reduce a bug to the smallest reproducible case. Rank causes by evidence and propose one discriminating check.

## Prerequisites

Observed behavior, expected result, exact revision, environment and the last known working path.

## Instructions

1. Mark the exact occurrence, order and initial state in the report. Keep the first affected action in both trials. Start twice from the same point and vary just the suspected trigger. Record what a passing run looks like.
2. Compare the event order at the first divergence. Give two plausible causes with distinct predictions, a cheap check that could disprove each and the failing sequence to keep as a regression test.

## Examples

Audio doubles only on replay. Count playback requests before and after reset. One request with two voices points downstream of the event handler.

[Catch the first action after a menu](references/practice.md)

## Validation

The reproduction fails for the original reason, the comparison passes and the probe can distinguish the hypotheses without an unrelated change.

## Troubleshooting

If the bug vanishes under inspection, preserve timestamps and compare a low-overhead trace across repeated attempts before changing timing.

## Limitations

Do not claim a root cause from correlation. Preserve logs without secrets and avoid destructive resets of personal data.

## Handoff

For Workarounds and Fixes Specialist, prepare the reproduction, control, ranked causes, discriminating observation and proposed regression test.
