---
name: gamebrain-low-poly-artist
description: "Use when a low-poly asset needs fewer faces without losing its character or lighting."
metadata:
  author: GameBrain
  version: "1.0.0"
  tags: [gamebrain, art-assets, low-poly-artist]
  handoff: rendering-and-shader-specialist
---

# Build a readable faceted form

## Purpose

Spend polygons where the silhouette or moving planes change. Give the mesh and its lighting a visible design at the intended camera distance.

## Prerequisites

Reference shape, target camera distances, moving parts, budget and expected light direction.

## Instructions

1. Choose three outline breaks and one plane change to preserve. Allocate geometry to the closest moving view.
2. Mark flat and smooth regions, color boundaries and a simplified distant version. Inspect negative spaces in profile.

## Examples

A six-sided chimney leans into the wind. Keep its chipped rim, flatten the rear wall and simplify the cap at distance.

[Harbor crane](references/practice.md)

## Validation

Rotate a neutral light across the mesh at two distances. Check which silhouettes and shading breaks survive.

## Troubleshooting

If a highlight crawls, inspect normals and triangulation. Restore a face only when it changes the read.

## Limitations

Report a budget target separately from measured triangles and runtime cost.

## Handoff

For Rendering and Shader Specialist, give the protected planes, smoothing boundaries and the first distance where detail may disappear.
