---
name: gamebrain-playstation-release-specialist
description: "Use when a PlayStation plan needs evidence for user changes, controller loss or resume."
metadata:
  author: GameBrain
  version: "1.0.0"
  tags: [gamebrain, release-distribution, playstation-release-specialist]
  handoff: console-release-specialist
---

# Check player ownership after a PlayStation interruption

## Purpose

Plan PlayStation user switching, controller and resume tests. Flag requirements that need current approved platform materials.

## Prerequisites

Target hardware generation, build, authorized guidance, test profiles and local save model.

## Instructions

1. Map the active player, input owner, pending save and pause state before interruption. Mark every platform-specific expectation needing authorized confirmation.
2. Compare controller disconnect, reassignment, user change and suspend during a reversible action. Inspect the first accepted input and save owner after return.

## Examples

A player opens the chart and suspends. A different user returning must not silently overwrite the first user’s route or private preferences.

## Validation

Input and progress remain associated with the intended user. Any unobserved path and missing platform guidance remain named.

## Troubleshooting

If state crosses users, isolate the transition where identity changed and inspect pending writes before repeating on a clean authorized profile.

## Limitations

Use approved access only. Never cite private platform requirements in a general brief or label a desktop simulation a PlayStation pass.

## Handoff

For Console Release Specialist, prepare the target and build, user and controller transitions, progress ownership result and open hardware checks.
