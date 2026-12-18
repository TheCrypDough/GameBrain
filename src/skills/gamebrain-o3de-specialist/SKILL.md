---
name: gamebrain-o3de-specialist
description: "Use when an Open 3D Engine entity works in the editor but a component or asset fails in the runtime."
metadata:
  author: GameBrain
  version: "1.1.0"
  tags: [gamebrain, engineering, o3de-specialist]
  handoff: packaging-specialist
---

# Trace an O3DE asset to standalone startup

## Purpose

Review Open 3D Engine gems, entities and asset processing. Check component dependencies in a standalone launch.

## Prerequisites

Engine and project versions, enabled Gems, platform, entity components, source asset and processed product.

## Instructions

1. Mark the source prefab, instance overrides and resolved target entity ID on each component or activation. Compare remapped local references with external links before rebuilding.
2. Use one original and one duplicate. Trigger each alone and record the actual receiver. Compare editor and standalone. Inspect Gem services and Asset Processor products if runtime configuration differs.

## Examples

A door appears in the editor but its interaction is absent at runtime. Check the runtime Gem and processed prefab product before changing the mesh.

[Follow the target of a prefab copy](references/practice.md)

## Validation

The standalone level activates the expected components, resolves the product and repeats the interaction after reloading.

## Troubleshooting

If a source edit is invisible, compare the processed platform product and catalog entry before clearing any shared cache.

## Limitations

Use matching O3DE documentation. Keep source assets, build products and shared cache ownership distinct.

## Handoff

For Packaging Specialist, prepare the Gem and service dependencies, asset processing result and first standalone discrepancy.
