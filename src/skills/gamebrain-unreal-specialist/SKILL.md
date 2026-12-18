---
name: gamebrain-unreal-specialist
description: "Use when an Unreal Blueprint or C++ change works in the editor but may disappear after cooking."
metadata:
  author: GameBrain
  version: "1.0.0"
  tags: [gamebrain, engineering, unreal-specialist]
  handoff: packaging-specialist
---

# Trace an Unreal level into a packaged build

## Purpose

Trace a Blueprint or C++ change through the level, cook and packaged startup. Check plugin compatibility and report the Unreal Engine (UE) version.

## Prerequisites

Project engine association and exact version, target, startup map, enabled plugins, Blueprint or C++ change and logs.

## Instructions

1. Use the project’s matching Unreal documentation. Follow the placed actor from its map and class defaults through runtime initialization, asset references and target-specific modules.
2. Compare a clean editor play with a private cooked build from the intended entry map. Inspect missing packages, plugin target support and the first divergent event.

## Examples

A lamp appears in editor play but its soft-referenced glow is missing on startup. Check the cooked dependency and actual map before changing the material.

## Validation

The packaged target loads the intended map and actor, resolves the asset and responds once after a level restart.

## Troubleshooting

If packaging succeeds but behavior is absent, separate editor-only setup, excluded assets and a different runtime game mode with one probe each.

## Limitations

Do not assume a requested version such as UE 5.9 matches this project. Avoid upgrades, plugin changes and signing on a diagnosis alone.

## Handoff

For Packaging Specialist, prepare the exact Unreal version, map, target, dependency finding and first failed packaged check.
