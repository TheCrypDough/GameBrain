---
name: gamebrain-terrain-generation-specialist
description: "Use when imported heights or procedural tiles must support drainage, traversal and consistent collision."
metadata:
  author: GameBrain
  version: "1.1.0"
  tags: [gamebrain, environment-simulation, terrain-generation-specialist]
  handoff: city-generation-specialist
---

# Join editable terrain without seams

## Purpose

Plan editable imported or procedural terrain with usable surface elevations, drainage, tile boundaries and collision. Verify the exported shape and scale in the selected engine.

## Prerequisites

Height source and rights, sample spacing, world scale, vertical reference, tile layout, seed and movement limits.

## Instructions

1. Set a shared sample grid and deterministic boundary rule. Apply large landforms before erosion and finer detail. Track drainage across the neighboring tiles.
2. Compare shared edge samples and normals, then trace a downhill path and an in-engine crossing at two detail levels. Check collision against the visible surface.

## Examples

A stream crosses two tiles. Generate the shared bank heights from world coordinates and walk the join after unloading and reloading its neighbor.

[Save the pass across a tile seam](references/practice.md)

## Validation

Runoff has a coherent route, required slopes remain usable and a crossing shows no gap, step or hidden collision wall.

## Troubleshooting

If a seam survives matching heights, compare normal sampling, edge overlap, height quantization and collision resolution independently.

## Limitations

Preserve source elevations and label invented features, filled gaps and exaggerated relief. Keep generation reversible.

## Handoff

For City Generation Specialist, prepare the terrain grid, height limits, drainage exclusions, traversal result and source uncertainty.
