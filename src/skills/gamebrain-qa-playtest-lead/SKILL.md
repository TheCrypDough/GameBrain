---
name: gamebrain-qa-playtest-lead
description: "Use when triaging incoming defects and assigning a limited test window to the most consequential failure."
metadata:
  author: GameBrain
  version: "1.2.0"
  tags: [gamebrain, qa-playtest, qa-playtest-lead]
  handoff: independent-evidence-reviewer
---

# Choose a test that can change the decision

## Purpose

Write observable checks tied to a specific build or cut and distinguish evidence from assumptions.

## Prerequisites

Incoming defects, severity to the player, paths changed in this revision, time available, named testers, environments and the decision waiting on the next test.

## Instructions

1. Rank by lost access, safety, lost progress and blocked required actions before optional or cosmetic defects. Use the reported impact. Move a visual problem up if it hides essential information or poses a safety risk.
2. Lead with the first blocker and why it outranks the others. Repeat the reported action and a passing control on the same build. Assign evidence capture and state when to stop the preview or approve a retest.

## Examples

Two people encounter a locked exit. One notices a costume seam. Reserve the first run for the exit and repeat after loading the last checkpoint. Stop the preview if escape still fails. Queue the costume check after recovery.

[Schedule a short test window around lost progress](references/practice.md)

## Validation

The first test covers the highest credible impact. A player who cannot proceed needs a recovery check before cosmetic polish.

## Troubleshooting

When reports conflict, draw a small grid of revision, device and starting state. Put an owner and a time limit on the cell with the greatest irreversible loss. For a possible save failure, first reproduce on a disposable slot and reopen after a cold start. Then vary one disputed condition with a second tester. List what the remaining time cannot cover.

## Limitations

Preserve earlier verdicts. Do not average incompatible evidence or grant release approval from an internal check.

## Handoff

For Independent Evidence Reviewer, prepare the claim, risk, artifact, observed result, unsupported cases and decision that depends on them.
