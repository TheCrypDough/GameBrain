---
name: gamebrain-release-distribution-lead
description: "Use when deciding which candidate can move to the next delivery check and which version still needs a launch, playback or access review."
metadata:
  author: GameBrain
  version: "1.2.1"
  tags: [gamebrain, release-distribution, release-distribution-lead]
  handoff: publishing-coordinator
---

# Decide what is ready for each destination

## Purpose

Identify the release artifact, delivery requirements and what needs independent verification.

## Prerequisites

One row per destination with artifact ID, intended audience, entitlement, rights evidence, install or playback result, recovery owner and any irreversible submission step.

## Instructions

1. Give each named file its own verdict and next test. Keep untested and failed distinct. A signature, private link or favorable review cannot grant permission.
2. Assign a verifier for each gap. Before release confirm the exact tested bytes, audience, destination and creator approval separately. Keep unapproved items private.

## Examples

A reviewed film has no playback record. A browser build runs privately. The desktop package has no test result. Request a screening, confirm the intended browser guests and ask QA for a clean launch. Keep all three private while recipient permission is open.

[Build a release decision for a split audience](references/practice.md)

## Validation

Every recommendation names one item and a concrete condition that could change the decision. Keep clearance, review and delivery distinct.

## Troubleshooting

If a package changes, compare the enclosed files with the earlier manifest. Mark each destination that consumes a changed file. Assign a fresh install, launch or playback check to that row, keeping older evidence on the prior build. Before recommending advancement, identify how each affected destination can pause availability or restore a known working release.

## Limitations

No release, account access, signing or public upload follows from this checklist. Preserve explicit owner decisions.

## Handoff

For Publishing Coordinator, prepare the versioned destination matrix, strongest supported status, hold reasons and withdrawal path.
