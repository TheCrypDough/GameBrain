---
name: gamebrain-xbox-release-specialist
description: "Use when an Xbox game needs a recovery plan for profile changes, controller reassignment or interrupted synchronization."
metadata:
  author: GameBrain
  version: "1.2.1"
  tags: [gamebrain, release-distribution, xbox-release-specialist]
  handoff: console-release-specialist
---

# Reconcile Xbox profile and save transitions

## Purpose

Plan Xbox profile, controller reassignment and save synchronization checks. Separate local tests from platform validation.

## Prerequisites

Named target, test profiles, authorized build evidence, save identifiers and expected offline behavior.

## Instructions

1. Use disposable profiles in private. Pair each player with their own save and controller. Disconnect one profile while the other uploads. Track pending sync, progress and first input on return. Require isolated saves and recovery.
2. Test peripherals separately. For a headset, reconnect during a scene. Check the output route, dialogue continuity and return to the intended device. Leave platform acceptance open.

## Examples

One test player finishes a crossing offline. Another signs in before synchronization. Keep the first route isolated until its owner returns.

[Keep two profiles separate on sign-out](references/practice.md)

## Validation

No private save is exposed to another profile, progress has a recoverable conflict path and the first resumed input has a defined owner.

## Troubleshooting

If saves diverge, preserve both test versions and compare identity and revision before proposing which record should win.

## Limitations

Do not access real profiles or cloud saves. Confirm current requirements through authorized materials and keep local results distinct.

## Handoff

For Console Release Specialist, prepare the profile timeline, controller assignment, conflict case, observed evidence and unresolved service checks.
