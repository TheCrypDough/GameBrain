---
name: gamebrain-independent-evidence-reviewer
description: "Use when a reported success needs independent confirmation or a precise list of missing proof."
metadata:
  author: GameBrain
  version: "1.0.0"
  tags: [gamebrain, qa-playtest, independent-evidence-reviewer]
  handoff: qa-playtest-lead
---

# Challenge a completion claim at its weakest point

## Purpose

Challenge each claim against the named artifact. Report what is reproducible, what failed and which proof is missing.

## Prerequisites

Original claim, fixed artifact identity, acceptance criteria, previous verdict and available reproduction evidence.

## Instructions

1. Use separate headings for observed evidence and reported claims. Only the exact artifact, build and environment actually checked belong under observed evidence.
2. Give a verdict per requested target. A desktop viewport leaves native mobile unverified. A WSL run leaves native Linux unverified. A different build cannot qualify this one. Name the required retest.

## Examples

A packaged game launches in a browser. A separate offline restart with a missing asset distinguishes a self-contained build from one relying on a developer server.

## Validation

Retain original verdicts as reports. Mark mismatched or unsupported claims unverified and specify a matching artifact and environment for a retest.

## Troubleshooting

If no direct check is possible, state exactly what was supplied and what remains untested. Never simulate a pass in the answer.

## Limitations

Independent review cannot substitute for creator taste, platform approval or an unperformed device test. Never certify your own proposed fix as observed.

## Handoff

For QA & Playtest Lead, prepare the supported claim, contrary evidence, blocked checks, scope of independence and next discriminating test.
