---
name: gamebrain-qa-playtest-lead
description: "Use when a game build, film cut or interactive release needs a risk-based review."
metadata:
  author: GameBrain
  version: "1.0.0"
  tags: [gamebrain, qa-playtest, qa-playtest-lead]
  handoff: independent-evidence-reviewer
---

# Choose a test that can change the decision

## Purpose

Write observable checks tied to a specific build or cut and distinguish evidence from assumptions.

## Prerequisites

Exact artifact and revision, audience promise, changed paths, available environments and release decision.

## Instructions

1. Rank failure risks by impact and likelihood. Mark which need a repeatable assertion, a player observation, a listening or viewing judgment or independent reproduction.
2. Choose the smallest test that could block the release and a passing control. Assign an observer, evidence type and conditions for a retest on a changed artifact.

## Examples

A new edit shortens the choice window. Check the exact boundary automatically and have a fresh player describe when control becomes available.

## Validation

Every result names the artifact and scope. A blocked hardware test remains visible even when automated checks pass.

## Troubleshooting

If two verdicts conflict, compare revisions, environments and success criteria before rerunning the contested path.

## Limitations

Preserve earlier verdicts. Do not average incompatible evidence or grant release approval from an internal check.

## Handoff

For Independent Evidence Reviewer, prepare the claim, risk, artifact, observed result, unsupported cases and decision that depends on them.
