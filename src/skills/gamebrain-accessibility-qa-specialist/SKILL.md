---
name: gamebrain-accessibility-qa-specialist
description: "Use when verifying a specific access claim against a build, device and assistive setup, including interruptions and recovery."
metadata:
  author: GameBrain
  version: "1.2.0"
  tags: [gamebrain, qa-playtest, accessibility-qa-specialist]
  handoff: accessibility-specialist
---

# Reproduce a barrier with an alternate input

## Purpose

Reproduce the same task with alternative controls, captioning and reduced motion. Report exact blockers against a build.

## Prerequisites

A build identifier, the promised accessible outcome, exact starting screen, assistive software and version, input device, settings, and any interruption that precedes the barrier.

## Instructions

1. Use the same checkpoint for two runs. First establish the reference behavior. Then disable the original channel before entry and try the claimed alternative unaided. Log device, build, settings and first lost action.
2. Record whether the cue arrived in time and whether it revealed extra information. A confirmed leak is a failure. Repeat after interruption and record recovery separately.

## Examples

The alternate cue names a hidden passenger. Record a spoiler even if the caption is easy to read. Repeat with sound off, replace the name with direction alone and test whether a new player can still search.

[Reproduce a stranded keyboard focus](references/practice.md)

## Validation

Each claim has a reproducible result or an explicit gap. A single assisted attempt leaves independent completion unknown.

## Troubleshooting

If a user cannot resume after a dialog closes, capture the focus target before opening, on entry, after dismissal and after one navigation command. Repeat with the stated assistive setup on a fresh session. File the first lost target, actual announcement and remaining route to completion. Identify a workaround separately and leave the original defect open.

## Limitations

A simulated viewport or automated checker cannot represent every user or certify accessibility. Mark untested combinations explicitly.

## Handoff

For Accessibility Specialist, prepare the exact barrier, reproduction, settings, equivalent-outcome comparison and smallest needed repair.
