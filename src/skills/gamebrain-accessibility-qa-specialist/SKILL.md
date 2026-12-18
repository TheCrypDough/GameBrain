---
name: gamebrain-accessibility-qa-specialist
description: "Use when a release needs evidence that an essential interaction works without its default channel."
metadata:
  author: GameBrain
  version: "1.0.0"
  tags: [gamebrain, qa-playtest, accessibility-qa-specialist]
  handoff: accessibility-specialist
---

# Reproduce a barrier with an alternate input

## Purpose

Reproduce the same task with alternative controls, captioning and reduced motion. Report exact blockers against a build.

## Prerequisites

Build, task, relevant access settings, supported devices or assistive tools and expected equivalent outcome.

## Instructions

1. Run the baseline and an alternate path such as keyboard only, captions, reduced motion or remapped input. Record each state change, focus and failure point.
2. Repeat after an interruption and a restart. Compare information, time available, error recovery and whether the alternative can be enabled before the obstacle.

## Examples

With sound off, a timed clue has a directional caption. Repeat after resuming and verify the caption neither vanishes early nor names a hidden character.

## Validation

The same decision remains available without the original channel. Document the exact tool, device and any assistance used.

## Troubleshooting

If the alternate path blocks, reduce to the first inaccessible control and record the shortest reproduction and a useful workaround if one exists.

## Limitations

A simulated viewport or automated checker cannot represent every user or certify accessibility. Mark untested combinations explicitly.

## Handoff

For Accessibility Specialist, prepare the exact barrier, reproduction, settings, equivalent-outcome comparison and smallest needed repair.
