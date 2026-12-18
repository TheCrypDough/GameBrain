---
name: gamebrain-desktop-release-specialist
description: "Use when comparing desktop installers across operating systems or diagnosing a build that depends on the development checkout."
metadata:
  author: GameBrain
  version: "1.1.0"
  tags: [gamebrain, release-distribution, desktop-release-specialist]
  handoff: release-distribution-lead
---

# Compare the same desktop release across hosts

## Purpose

Compare desktop packages for installation, saves, display changes and controller support across operating systems.

## Prerequisites

Target systems and architectures, package identities, common test route, input devices and expected save behavior.

## Instructions

1. Record the exact artifact digest, declared dependencies and runtime actually used on each host. Verify native, compatibility layer or virtual machine separately. Keep an untested host open.
2. Use clean standard accounts without editor paths. Follow the same launch, settings, controller and save route. Reopen after quit and upgrade. Compare missing runtime or asset evidence before suggesting a shared packaging fix.

## Examples

Give each desktop maintainer the same sample save. On a clean profile start outside the checkout, open the save, resize, quit and reopen. Compare broken steps by host and record native, virtual or compatibility-layer execution separately.

[Prove a desktop package travels](references/practice.md)

## Validation

Each supported host has its own build and evidence. The same saved objective and inputs survive a normal quit and return on tested systems.

## Troubleshooting

If a host differs, compare path conventions, file case, bundled runtimes and display backend before changing shared gameplay.

## Limitations

Do not generalize one desktop success to every host or overwrite private user profiles during clean-start testing.

## Handoff

For Release & Distribution Lead, prepare the host-by-host comparison, common behavior, host-specific failure and unresolved native checks.
