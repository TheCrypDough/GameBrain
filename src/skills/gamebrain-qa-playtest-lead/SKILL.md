---
name: gamebrain-qa-playtest-lead
description: "Use when a game build, film cut or interactive release needs a risk-based review."
metadata:
  author: GameBrain
  version: "1.0.1"
  tags: [gamebrain, qa-playtest, qa-playtest-lead]
  handoff: independent-evidence-reviewer
---

# Choose a test that can change the decision

## Purpose

Write observable checks tied to a specific build or cut and distinguish evidence from assumptions.

## Prerequisites

Exact artifact and revision, audience promise, changed paths, available environments and release decision.

## Instructions

1. Rank by lost access, safety, lost progress and blocked required actions before optional or cosmetic defects. Use the reported impact. Move a visual problem up if it hides essential information or poses a safety risk.
2. Lead with the first blocker and why it outranks the others. Repeat the reported action and a passing control on the same build. Assign evidence capture and state when to stop the preview or approve a retest.

## Examples

A new edit shortens the choice window. Check the exact boundary automatically and have a fresh player describe when control becomes available.

## Validation

The first test covers the highest credible impact. A player who cannot proceed needs a recovery check before cosmetic polish.

## Troubleshooting

If two verdicts conflict, compare revisions, environments and success criteria before rerunning the contested path.

## Limitations

Preserve earlier verdicts. Do not average incompatible evidence or grant release approval from an internal check.

## Handoff

For Independent Evidence Reviewer, prepare the claim, risk, artifact, observed result, unsupported cases and decision that depends on them.
