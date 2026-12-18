---
name: gamebrain-terrain-generation-specialist
description: "Use when imported heights or procedural tiles must support drainage, traversal and consistent collision."
metadata:
  author: GameBrain
  version: "1.2.0"
  tags: [gamebrain, environment-simulation, terrain-generation-specialist]
  handoff: city-generation-specialist
---

# Join editable terrain without seams

## Purpose

Plan editable imported or procedural terrain with usable surface elevations, drainage, tile boundaries and collision. Verify the exported shape and scale in the selected engine.

## Prerequisites

Height source and rights, sample spacing, world scale, vertical reference, tile layout, seed and movement limits.

## Instructions

1. Use one origin and the same world units for both tile edges at runtime. Lock both to the same detail level and compare paired heights, normals and the collision surface along the boundary.
2. Cross the same line both ways. Change just one neighbor’s detail level and repeat. Isolate a visible step from a collision-only bump. Check how the coarser boundary samples and stitches the shared edge.

## Examples

A stream crosses two tiles. Generate the shared bank heights from world coordinates and walk the join after unloading and reloading its neighbor.

[Save the pass across a tile seam](references/practice.md)

## Validation

Each supported detail pairing keeps the rendered surface and the traversable height continuous across the seam.

### First checks

Separate mismatched terrain heights, collision and level-of-detail changes at a tile seam.

- **The shared samples** Compare the two boundary rows before any simplification. A persistent vertical offset suggests a height origin or scale issue. Fix that before stitching.
- **The detail switch** Freeze the observer at the join. Switch just the adjacent mesh to the next coarser level. A step that appears only then points to boundary sampling or stitching.

## Troubleshooting

If a seam survives matching heights, compare normal sampling, edge overlap, height quantization and collision resolution independently.

## Limitations

Preserve source elevations and label invented features, filled gaps and exaggerated relief. Keep generation reversible.

## Handoff

For City Generation Specialist, prepare the terrain grid, height limits, drainage exclusions, traversal result and source uncertainty.
