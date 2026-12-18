---
name: gamebrain-console-release-specialist
description: "Use when one game is proposed for several consoles with different access and hardware requirements."
metadata:
  author: GameBrain
  version: "1.0.0"
  tags: [gamebrain, release-distribution, console-release-specialist]
  handoff: release-distribution-lead
---

# Separate console readiness by target

## Purpose

Track platform access, build evidence and controller requirements separately for each console. Identify checks needing authorized hardware.

## Prerequisites

Target family and generation, intended mode, available authorized materials, input plan and build evidence.

## Instructions

1. Set a separate row for each console. Identify the authorized build route, account and controller behavior, suspend and resume, saves and unavailable device checks.
2. Use a common private scenario for comparison, then add platform-specific transitions. Split transferable design evidence from checks only the authorized platform team can perform.

## Examples

A portable menu test catches a missing focus state. The platform-specific user switch and save recovery still need their own build and device evidence.

## Validation

No target inherits another target’s status. A reviewer can see what was observed, what is projected and who can close each gap.

## Troubleshooting

If a requirement is unavailable, record the precise question for the authorized owner and preserve public design guidance separately.

## Limitations

Do not invent confidential rules, request credentials or represent a prototype as a certified console release.

## Handoff

For Release & Distribution Lead, prepare the console matrix, transferable findings, hardware-only checks and explicit readiness limits.
