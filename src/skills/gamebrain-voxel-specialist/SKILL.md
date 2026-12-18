---
name: gamebrain-voxel-specialist
description: "Use when a block world needs a clear silhouette and consistent edits at chunk boundaries."
metadata:
  author: GameBrain
  version: "1.0.0"
  tags: [gamebrain, art-assets, voxel-specialist]
  handoff: terrain-generation-specialist
---

# Keep voxel edits seamless across chunks

## Purpose

Choose voxel scale, palette and chunk boundaries. Test surface seams, distant silhouettes and edits across chunks.

## Prerequisites

Cell size, chunk extent, palette, view distance, edit rule and target device.

## Instructions

1. Set a world-to-cell convention for positive and negative coordinates. Give shared faces a single visibility rule and identify the neighbors affected by an edit.
2. Compare near and far silhouettes. Add and remove a cell on a face, edge and corner, then reload the adjacent chunk in the opposite order.

## Examples

Removing the final solid cell on a boundary exposes the neighbor’s side. Rebuilding only the edited chunk leaves a hole until the second mesh updates.

## Validation

The same edit yields matching geometry and collision after reload. No duplicate faces, seams or palette jumps appear at the join.

## Troubleshooting

If a seam exists only west of the origin, check floor division and local cell indices before changing the mesher.

## Limitations

Keep visual simplification independent from saved world state. Report budgets as measured only after target-device testing.

## Handoff

For Terrain Generation Specialist, prepare the grid convention, affected neighbors, boundary edits and distance comparisons.
