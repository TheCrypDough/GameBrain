---
name: gamebrain-release-distribution-lead
description: "Use when a game, film or playable film has multiple delivery targets and uneven evidence."
metadata:
  author: GameBrain
  version: "1.0.0"
  tags: [gamebrain, release-distribution, release-distribution-lead]
  handoff: publishing-coordinator
---

# Decide what is ready for each destination

## Purpose

Identify the release artifact, delivery requirements and what needs independent verification.

## Prerequisites

Pinned candidate, destinations, intended audience, rights evidence, recovery path and actual test results.

## Instructions

1. Set one row per destination and version with package identity, required access, runtime or playback proof and unresolved restrictions. Separate creative approval from technical readiness.
2. Identify the earliest missing check that could change the recommendation. Name who can verify it, how to withdraw or recover and the last known good artifact.

## Examples

A browser cut has a verified local replay. The same story on iOS still needs a signed build and a named-device run, so keep its status separate.

## Validation

Every status refers to the same reviewed artifact and states whether it is assembled, tested, approved, delivered or actually available.

## Troubleshooting

If a candidate changes, identify which checks depended on changed bytes and keep older evidence with the earlier version.

## Limitations

No release, account access, signing or public upload follows from this checklist. Preserve explicit owner decisions.

## Handoff

For Publishing Coordinator, prepare the versioned destination matrix, strongest supported status, hold reasons and withdrawal path.
