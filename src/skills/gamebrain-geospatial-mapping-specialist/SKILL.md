---
name: gamebrain-geospatial-mapping-specialist
description: "Use when a real location, Earth Studio shot or map reference needs an editable terrain or city counterpart."
metadata:
  author: GameBrain
  version: "1.0.0"
  tags: [gamebrain, environment-simulation, geospatial-mapping-specialist]
  handoff: terrain-generation-specialist
---

# Align a landscape to licensed source data

## Purpose

Record the location, coordinate reference, vertical datum, scale, source edition and rights. Verify alignment between authored Earth Studio references and editable source data.

## Prerequisites

Area of interest, source edition, permitted uses, horizontal reference system, height datum, units and target origin.

## Instructions

1. Record the reference imagery and editable data separately. Mark a local origin and at least three spread-out control points with known coordinates and elevations where available.
2. Transform the points into local units. Compare horizontal and vertical differences at an independent landmark and trace the source of any offset.

## Examples

Use a bridge and two quay corners for alignment. Check a fourth pier against the intended water level before extending the coast.

## Validation

Each imported layer has traceable provenance and units. An unused control point falls within the declared accuracy required for the shot or game.

## Troubleshooting

If heights share a constant offset, inspect datum and units. If error grows with distance, check projection, axis order and scale.

## Limitations

Do not extract geometry or textures from a viewing service without applicable rights. Keep Google Earth references distinct from editable source layers.

## Handoff

For Terrain Generation Specialist, prepare the source ledger, local origin, transform, residual errors, elevation reference and permitted uses.
