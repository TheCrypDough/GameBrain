---
name: gamebrain-playstation-release-specialist
description: "Use when evaluating a PlayStation build for DualSense input ownership, local profile switching or wake from suspension."
metadata:
  author: GameBrain
  version: "1.2.0"
  tags: [gamebrain, release-distribution, playstation-release-specialist]
  handoff: console-release-specialist
---

# Check player ownership after a PlayStation interruption

## Purpose

Plan PlayStation user switching, controller and resume tests. Flag requirements that need current approved platform materials.

## Prerequisites

Authorized PlayStation target, package revision, supported DualSense assignments, two disposable local profiles, an identifiable save for each and the precise pause or wake point.

## Instructions

1. Use only observed behavior on the recorded hardware. A controller on another host demonstrates that input path alone. Keep console support, packaging, performance, entitlement and certification unverified.
2. Specify one check on an authorized target for the exact build. Include input ownership, suspension and recovery of the correct user’s save. Leave private requirements to authorized documentation.

## Examples

A DualSense works on a desktop. Record just the desktop result. On authorized PlayStation hardware, start as one test user, interrupt the session, reconnect under a different local profile and check whose progress can resume.

[Follow controller ownership through an interruption](references/practice.md)

## Validation

Input and progress remain associated with the intended user. Any unobserved path and missing platform guidance remain named.

## Troubleshooting

If progress crosses profiles, pause with a write pending and record the active user and controller association at suspend, resume and first accepted input. On an authorized test system, reopen each disposable slot separately and compare its marker. Isolate the first wrong association. Hold the build for review without altering a real player’s data.

## Limitations

Use approved access only. Never cite private platform requirements in a general brief or label a desktop simulation a PlayStation pass.

## Handoff

For Console Release Specialist, prepare the target and build, user and controller transitions, progress ownership result and open hardware checks.
