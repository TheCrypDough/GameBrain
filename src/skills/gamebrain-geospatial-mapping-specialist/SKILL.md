---
name: gamebrain-geospatial-mapping-specialist
description: "Use when a real location, Earth Studio shot or map reference needs an editable terrain or city counterpart."
metadata:
  author: GameBrain
  version: "1.1.0"
  tags: [gamebrain, environment-simulation, geospatial-mapping-specialist]
  handoff: terrain-generation-specialist
---

# Align a landscape to licensed source data

## Purpose

Record the location, coordinate reference, vertical datum, scale, source edition and rights. Verify alignment between authored Earth Studio references and editable source data.

## Prerequisites

Area of interest, source edition, permitted uses, horizontal reference system, height datum, units and target origin.

## Instructions

1. Keep Google Earth as a viewing reference and the camera path as shot data. Use independent permitted elevation and building outlines for an editable world. Check each layer’s rights and credits.
2. Record the horizontal reference, height datum, origin and units. Match three well-separated control points and measure east, north and height error at a fourth. Leave unverified permissions and precision open.

## Examples

Use a bridge and two quay corners for alignment. Check a fourth pier against the intended water level before extending the coast.

[Fit a camera to separately sourced ground](references/practice.md)

## Validation

Each imported layer has traceable provenance and units. An unused control point falls within the declared accuracy required for the shot or game.

## Troubleshooting

If heights share a constant offset, inspect datum and units. If error grows with distance, check projection, axis order and scale.

## Limitations

Do not extract geometry or textures from a viewing service without applicable rights. Keep Google Earth references distinct from editable source layers.

## Handoff

For Terrain Generation Specialist, prepare the source ledger, local origin, transform, residual errors, elevation reference and permitted uses.
