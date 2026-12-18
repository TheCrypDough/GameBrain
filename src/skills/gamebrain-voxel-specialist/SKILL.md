---
name: gamebrain-voxel-specialist
description: "Use when a block world needs a clear silhouette and consistent edits at chunk boundaries."
metadata:
  author: GameBrain
  version: "1.1.0"
  tags: [gamebrain, art-assets, voxel-specialist]
  handoff: terrain-generation-specialist
---

# Keep voxel edits seamless across chunks

## Purpose

Choose voxel scale, palette and chunk boundaries. Test surface seams, distant silhouettes and edits across chunks.

## Prerequisites

Cell size, chunk extent, palette, view distance, edit rule and target device.

## Instructions

1. For a shape problem, mark the cells that form the essential outline and negative spaces. Compare the source with each simplification from the same viewpoints at the smallest viewing size.
2. Protect silhouette edges during merging. Compare backlit profiles at each detail transition. For a chunk seam, check the existing coordinate convention and neighbor visibility after an edit and reload.

## Examples

Removing the final solid cell on a boundary exposes the neighbor’s side. Rebuilding only the edited chunk leaves a hole until the second mesh updates.

[Edit a voxel at a four-chunk corner](references/practice.md)

## Validation

The same edit yields matching geometry and collision after reload. No duplicate faces, seams or palette jumps appear at the join.

## Troubleshooting

If a seam exists only west of the origin, check floor division and local cell indices before changing the mesher.

## Limitations

Keep visual simplification independent from saved world state. Report budgets as measured only after target-device testing.

## Handoff

For Terrain Generation Specialist, prepare the grid convention, affected neighbors, boundary edits and distance comparisons.
