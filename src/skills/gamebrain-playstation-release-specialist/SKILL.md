---
name: gamebrain-playstation-release-specialist
description: "Use when evaluating a PlayStation build for DualSense input ownership, local profile switching or wake from suspension."
metadata:
  author: GameBrain
  version: "1.1.0"
  tags: [gamebrain, release-distribution, playstation-release-specialist]
  handoff: console-release-specialist
---

# Check player ownership after a PlayStation interruption

## Purpose

Plan PlayStation user switching, controller and resume tests. Flag requirements that need current approved platform materials.

## Prerequisites

Target hardware generation, build, authorized guidance, test profiles and local save model.

## Instructions

1. Use only observed behavior on the recorded hardware. A controller on another host demonstrates that input path alone. Keep console support, packaging, performance, entitlement and certification unverified.
2. Specify one check on an authorized target for the exact build. Include input ownership, suspension and recovery of the correct user’s save. Leave private requirements to authorized documentation.

## Examples

A DualSense works on a desktop. Record just the desktop result. On authorized PlayStation hardware, start as one test user, interrupt the session, reconnect under a different local profile and check whose progress can resume.

[Follow controller ownership through an interruption](references/practice.md)

## Validation

Input and progress remain associated with the intended user. Any unobserved path and missing platform guidance remain named.

## Troubleshooting

If state crosses users, isolate the transition where identity changed and inspect pending writes before repeating on a clean authorized profile.

## Limitations

Use approved access only. Never cite private platform requirements in a general brief or label a desktop simulation a PlayStation pass.

## Handoff

For Console Release Specialist, prepare the target and build, user and controller transitions, progress ownership result and open hardware checks.
