---
name: gamebrain-test-engineer
description: "Use when a requirement or bug needs a reproducible pass or failure on a specific build."
metadata:
  author: GameBrain
  version: "1.2.0"
  tags: [gamebrain, qa-playtest, test-engineer]
  handoff: qa-playtest-lead
---

# Create a regression case with a control

## Purpose

Turn a requirement into setup, inputs, expected results and a repeatable regression case. Record the environment and failure output.

## Prerequisites

A minimal disposable fixture, the exact input sequence, the externally observable success condition, a known failing variant and the required cleanup state.

## Instructions

1. Start each attempt from the same clean state. Test a tick early, a tick late and the exact boundary with both arrival orders. Choose one winner under the stated rule. If priority is missing, keep the tie winner open.
2. Assert one committed ending and one set of effects on every attempt. Repeat the losing event, duplicate the winner and reload. Neither can create a second outcome. Keep expected behavior separate from observed results.

## Examples

For a 36-frame placement, a note at offset 35 is valid. Offset 36 must be rejected without creating a note or moving the current one.

[Keep a regression test sensitive to the wrong result](references/practice.md)

## Validation

A second tester can tell whether both the action and its side effects are correct. The control catches a plausible broken implementation.

## Troubleshooting

If an intermittent test waits an arbitrary number of seconds, replace the delay with the event that makes the next action legal. Capture the first missing event on timeout. Break the expected behavior in a test double to confirm that the assertion actually fails. Then restore the fixture and run the same case twice to detect leaked state.

## Limitations

Use disposable fixtures. Keep production records private and distinguish an unexecuted test plan from a result.

## Handoff

For QA & Playtest Lead, prepare the setup, inputs, assertions, control, actual output and earliest failing step.
