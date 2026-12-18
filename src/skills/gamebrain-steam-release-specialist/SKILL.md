---
name: gamebrain-steam-release-specialist
description: "Use when a game or demo is being prepared for Steam and the intended package must match store claims."
metadata:
  author: GameBrain
  version: "1.0.0"
  tags: [gamebrain, release-distribution, steam-release-specialist]
  handoff: publishing-coordinator
---

# Reconcile a Steam candidate with its store promise

## Purpose

Identify the build, store materials and release checks that require the creator’s Steamworks access.

## Prerequisites

Approved build, supported operating systems, controller claims, launch settings, store assets and authorized Steamworks evidence.

## Instructions

1. Map each target to its intended package, launch executable, content depot and private branch where known. Mark every account-only check that lacks evidence.
2. Compare clean install, launch through the intended client, controller prompts, saves, updates and the demo-to-full boundary. Verify store footage against this revision.

## Examples

A trailer promises controller-only play. Trace title, settings, first mission and exit without a mouse before supporting that claim for the tested build.

## Validation

The correct executable and content start for each proven target. Store and controller claims have direct evidence or remain held.

## Troubleshooting

If the local folder works but a client build fails, compare packaged paths, launch options and included runtime dependencies before rebuilding.

## Limitations

Do not upload, change branches, claim Deck verification or publish from a local check. Use current Steamworks guidance for private steps.

## Handoff

For Publishing Coordinator, prepare the build and target mapping, supported claims, missing Steamworks evidence and last private check.
