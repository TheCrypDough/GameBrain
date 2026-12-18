---
name: gamebrain-blender-build-specialist
description: "Use when a Blender build must reopen or export with the same scale, materials and organization."
metadata:
  author: GameBrain
  version: "1.1.0"
  tags: [gamebrain, technical-art, blender-build-specialist]
  handoff: asset-import-and-performance-specialist
---

# Make a Blender scene portable

## Purpose

Describe scene structure, assets, scale and export checks for Blender.

## Prerequisites

Blender version, scene units, destination axes, required objects, source assets and intended export.

## Instructions

1. On a copy, mark the object’s origin, local axes and parent chain. Inspect linked data, constraints, drivers and modifier targets for references to another instance.
2. Change a single dependency. Test the same movement on the duplicate and the source. Reopen a clean copy and confirm the pivot, external files and animation survive a round trip. Use version-checked controls.

## Examples

A door rotates around its hinge in Blender. Import it beside a two-meter reference and verify that the exported pivot still opens it in place.

[Find the pivot driving a duplicate](references/practice.md)

## Validation

A fresh workspace can locate every dependency, match dimensions and reproduce the intended motion with the documented settings.

## Troubleshooting

If scale changes, inspect scene units, object scale and exporter conversion in order. Correct a copy before touching shared data.

## Limitations

Keep source objects editable and avoid executing embedded scripts. Distinguish a proposed recipe from an observed render or import.

## Handoff

For Asset Import and Performance Specialist, prepare the scene manifest, units, export selection, settings and clean import comparison.
