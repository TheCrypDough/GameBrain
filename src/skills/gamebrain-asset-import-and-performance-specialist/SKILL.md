---
name: gamebrain-asset-import-and-performance-specialist
description: "Use when a model, scene or texture set looks correct in the authoring tool but may be expensive in the player."
metadata:
  author: GameBrain
  version: "1.0.0"
  tags: [gamebrain, technical-art, asset-import-and-performance-specialist]
  handoff: performance-qa-specialist
---

# Measure the cost of a clean import

## Purpose

Budget mesh detail, texture memory and load times. Check import settings and compare a representative scene on target hardware.

## Prerequisites

Pinned asset version, target device, import settings, representative scene and performance budget.

## Instructions

1. Set a clean baseline. Record imported geometry, material count, texture dimensions and formats, mip levels, load boundary and collision settings.
2. Compare cold load, warm revisit and repeated unloads against a single changed asset. Check visual quality from the nearest and farthest required views.

## Examples

A harbor crate imports four separate surface maps. Compare a packed version using the same view and inspect edge quality after the first mip transition.

## Validation

The tested variant preserves required detail and has traceable size, memory and timing evidence. Separate compressed storage from working memory.

## Troubleshooting

If memory keeps growing, repeat the same unload path and inspect retained textures or shared references before lowering resolution.

## Limitations

Do not extrapolate desktop measurements to a phone. Keep the source asset and tested import settings reproducible.

## Handoff

For Performance QA Specialist, prepare the before and after import settings, load samples, memory evidence and scene reproduction steps.
