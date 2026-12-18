---
name: gamebrain-3d-modeler
description: "Use when a generated or hand-built model must move, shade and survive transfer to an engine."
metadata:
  author: GameBrain
  version: "1.0.0"
  tags: [gamebrain, art-assets, 3d-modeler]
  handoff: rigging-specialist
---

# Prepare a mesh for motion and import

## Purpose

Define silhouette, real scale, topology, UVs and pivots. Check a Tripo or Blender mesh against rigging and import budgets.

## Prerequisites

Target dimensions, nearest camera, moving joints, source mesh and destination budget.

## Instructions

1. Check silhouette beside a scale reference, then inspect normals, disconnected surfaces, topology around bends, UV seams, pivot and local axes.
2. Use a minimal round trip from Tripo or Blender to the intended destination. Compare the same pose, dimensions, material slots and draw cost before polishing.

## Examples

A rain boot looks right in the sculpt but its pivot sits at the toe. Place it at the intended hinge and test the ankle bend in profile.

## Validation

The imported mesh faces the right direction, keeps scale and silhouette, and survives the extreme pose without a visible split.

## Troubleshooting

If deformation pinches, isolate the joint on a plain material and compare edge spacing with weights before adding geometry.

## Limitations

A generated mesh still needs source rights and import checks. Preserve the original while testing fixes.

## Handoff

For Rigging Specialist, prepare the scale reference, pivot convention, bend risks, UV exceptions and round-trip comparison.
