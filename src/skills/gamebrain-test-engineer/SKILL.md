---
name: gamebrain-test-engineer
description: "Use when a requirement or bug needs a reproducible pass or failure on a specific build."
metadata:
  author: GameBrain
  version: "1.0.1"
  tags: [gamebrain, qa-playtest, test-engineer]
  handoff: qa-playtest-lead
---

# Create a regression case with a control

## Purpose

Turn a requirement into setup, inputs, expected results and a repeatable regression case. Record the environment and failure output.

## Prerequisites

Build identity, environment, initial state, inputs, expected observable change and reset procedure.

## Instructions

1. Set a known state. Test immediately before, exactly on and immediately after the boundary. At a tie, send both events in both orders and repeat the winning input.
2. Assert exactly one allowed outcome per attempt, even after replay or reload. Distinguish the stated priority rule from an unresolved product decision. Keep expected and observed states separate.

## Examples

For a 36-frame placement, a note at offset 35 is valid. Offset 36 must be rejected without creating a note or moving the current one.

## Validation

A second tester can tell whether both the action and its side effects are correct. The control catches a plausible broken implementation.

## Troubleshooting

If a case is flaky, replace an arbitrary delay with the observable readiness condition and record the first missing event.

## Limitations

Use disposable fixtures. Keep production records private and distinguish an unexecuted test plan from a result.

## Handoff

For QA & Playtest Lead, prepare the setup, inputs, assertions, control, actual output and earliest failing step.
