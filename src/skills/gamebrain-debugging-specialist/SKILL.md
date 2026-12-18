---
name: gamebrain-debugging-specialist
description: "Use when a bug report has a symptom but the cause is uncertain."
metadata:
  author: GameBrain
  version: "1.0.0"
  tags: [gamebrain, engineering, debugging-specialist]
  handoff: workarounds-and-fixes-specialist
---

# Choose the test that separates two causes

## Purpose

Reduce a bug to the smallest reproducible case. Rank causes by evidence and propose one discriminating check.

## Prerequisites

Observed behavior, expected result, exact revision, environment and the last known working path.

## Instructions

1. Reduce to the shortest reproducible sequence while keeping a passing comparison. Mark the first divergence and rank two plausible causes by current evidence.
2. For each cause predict a different outcome of one cheap probe. Specify what would rule it out and which regression case should stay after repair.

## Examples

Audio doubles only on replay. Count playback requests before and after reset. One request with two voices points downstream of the event handler.

## Validation

The reproduction fails for the original reason, the comparison passes and the probe can distinguish the hypotheses without an unrelated change.

## Troubleshooting

If the bug vanishes under inspection, preserve timestamps and compare a low-overhead trace across repeated attempts before changing timing.

## Limitations

Do not claim a root cause from correlation. Preserve logs without secrets and avoid destructive resets of personal data.

## Handoff

For Workarounds and Fixes Specialist, prepare the reproduction, control, ranked causes, discriminating observation and proposed regression test.
