---
name: gamebrain-asset-import-and-performance-specialist
description: "Use when a model, scene or texture set looks correct in the authoring tool but may be expensive in the player."
metadata:
  author: GameBrain
  version: "1.1.0"
  tags: [gamebrain, technical-art, asset-import-and-performance-specialist]
  handoff: performance-qa-specialist
---

# Measure the cost of a clean import

## Purpose

Budget mesh detail, texture memory and load times. Check import settings and compare a representative scene on target hardware.

## Prerequisites

Pinned asset version, target device, import settings, representative scene and performance budget.

## Instructions

1. Use a fixed view and a clean runtime. Separate file bytes from resident meshes, decoded texture formats, mip levels and collision memory. Count submitted draws, material slots and visible parts separately.
2. Compare cold load, warm return and unload. Change one import setting on a copy and compare memory, draw count and appearance with baseline. Request the target budget instead of assuming a limit.

## Examples

A harbor crate imports four separate surface maps. Compare a packed version using the same view and inspect edge quality after the first mip transition.

[Explain why a small download occupies more memory](references/practice.md)

## Validation

The tested variant preserves required detail and has traceable size, memory and timing evidence. Separate compressed storage from working memory.

## Troubleshooting

If memory keeps growing, repeat the same unload path and inspect retained textures or shared references before lowering resolution.

## Limitations

Do not extrapolate desktop measurements to a phone. Keep the source asset and tested import settings reproducible.

## Handoff

For Performance QA Specialist, prepare the before and after import settings, load samples, memory evidence and scene reproduction steps.
