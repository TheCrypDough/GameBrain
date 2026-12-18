---
name: gamebrain-xbox-release-specialist
description: "Use when an Xbox game needs a recovery plan for profile changes, controller reassignment or interrupted synchronization."
metadata:
  author: GameBrain
  version: "1.1.0"
  tags: [gamebrain, release-distribution, xbox-release-specialist]
  handoff: console-release-specialist
---

# Reconcile Xbox profile and save transitions

## Purpose

Plan Xbox profile, controller reassignment and save synchronization checks. Separate local tests from platform validation.

## Prerequisites

Named target, test profiles, authorized build evidence, save identifiers and expected offline behavior.

## Instructions

1. Trace active profile, input ownership, local progress and pending synchronization separately. Mark when a reconnect or reassignment can change identity.
2. Compare offline progress, controller reassignment and reconnect under the original and a different profile. Check a conflicting newer save using synthetic records.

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
