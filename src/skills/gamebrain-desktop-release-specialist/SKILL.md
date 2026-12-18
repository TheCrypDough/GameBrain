---
name: gamebrain-desktop-release-specialist
description: "Use when a Windows, macOS or Linux package must work away from its development environment."
metadata:
  author: GameBrain
  version: "1.0.0"
  tags: [gamebrain, release-distribution, desktop-release-specialist]
  handoff: release-distribution-lead
---

# Compare the same desktop release across hosts

## Purpose

Compare desktop packages for installation, saves, display changes and controller support across operating systems.

## Prerequisites

Target systems and architectures, package identities, common test route, input devices and expected save behavior.

## Instructions

1. Use the same route on each host. Compare clean launch, writable user data, window and display changes, controller switching, restart and update recovery.
2. Record package-specific requirements and observed failures separately. Distinguish native, compatibility-layer and virtualized runs before recommending a common fix.

## Examples

One package writes saves beside the executable. Compare a normal user launch from a read-only install location and check where the next session looks.

## Validation

Each supported host has its own build and evidence. The same saved objective and inputs survive a normal quit and return on tested systems.

## Troubleshooting

If a host differs, compare path conventions, file case, bundled runtimes and display backend before changing shared gameplay.

## Limitations

Do not generalize one desktop success to every host or overwrite private user profiles during clean-start testing.

## Handoff

For Release & Distribution Lead, prepare the host-by-host comparison, common behavior, host-specific failure and unresolved native checks.
