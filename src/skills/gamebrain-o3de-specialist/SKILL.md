---
name: gamebrain-o3de-specialist
description: "Use when an Open 3D Engine entity works in the editor but a component or asset fails in the runtime."
metadata:
  author: GameBrain
  version: "1.0.0"
  tags: [gamebrain, engineering, o3de-specialist]
  handoff: packaging-specialist
---

# Trace an O3DE asset to standalone startup

## Purpose

Review Open 3D Engine gems, entities and asset processing. Check component dependencies in a standalone launch.

## Prerequisites

Engine and project versions, enabled Gems, platform, entity components, source asset and processed product.

## Instructions

1. Map required and provided component services, Gem activation and runtime dependencies. Mark the Asset Processor result and product used by the target.
2. Compare editor activation with standalone startup from a clean content set. Follow the first missing product, unresolved service or wrong level in the log.

## Examples

A door appears in the editor but its interaction is absent at runtime. Check the runtime Gem and processed prefab product before changing the mesh.

## Validation

The standalone level activates the expected components, resolves the product and repeats the interaction after reloading.

## Troubleshooting

If a source edit is invisible, compare the processed platform product and catalog entry before clearing any shared cache.

## Limitations

Use matching O3DE documentation. Keep source assets, build products and shared cache ownership distinct.

## Handoff

For Packaging Specialist, prepare the Gem and service dependencies, asset processing result and first standalone discrepancy.
