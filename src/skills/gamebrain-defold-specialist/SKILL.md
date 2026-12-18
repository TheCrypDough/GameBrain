---
name: gamebrain-defold-specialist
description: "Use when a Defold collection loads without input, misses a message or hits a resource limit."
metadata:
  author: GameBrain
  version: "1.1.0"
  tags: [gamebrain, engineering, defold-specialist]
  handoff: gameplay-systems-engineer
---

# Follow a Defold message into a loaded collection

## Purpose

Map collections, messages, scripts and input focus. Check collection loading and resource limits on the target bundle.

## Prerequisites

Engine version, collection hierarchy, component addresses, proxy lifecycle and bundle target.

## Instructions

1. Log actual sender, address, message order and collection lifetime across load, initialization, enable and unload. Trace input focus acquisition and release for the departing and arriving screens. Leave guessed message names out.
2. Compare the same first press on clean entry and after reload in a target build. Mark the ordered recipients, which one consumes the press and whether the old menu still exists. Stop at the first difference.

## Examples

A map opens over a boat scene. When the map closes, one press should go to the boat again without the old map consuming it.

[Trace the first press after loading](references/practice.md)

## Validation

The intended component receives the action once after each transition and the bundle stays inside measured resource limits.

## Troubleshooting

If a message disappears, check the target address and readiness at send time before increasing resource limits.

## Limitations

Do not assume editor settings or device extensions match a deployed bundle. Verify the actual configuration.

## Handoff

For Gameplay Systems Engineer, prepare the recipient map, load and focus order, resource usage and re-entry case.
