---
name: gamebrain-texture-and-materials-artist
description: "Use when a PBR material looks wrong after tiling or transfer between tools."
metadata:
  author: GameBrain
  version: "1.0.0"
  tags: [gamebrain, art-assets, texture-and-materials-artist]
  handoff: lighting-artist
---

# Match material scale and surface response

## Purpose

Specify PBR texture maps, color spaces and texel density. Check Poly Haven material tiling, normal orientation and scale in the target lighting.

## Prerequisites

Asset origin, physical dimensions, UV coverage, target renderer, channel layout and two lighting conditions.

## Instructions

1. Map base color, normal, roughness, metalness and height to the target slots. Use the documented color transform for color and the correct data interpretation for non-color maps.
2. Compare texel density against a known object. Rotate a grazing light over a tiled patch to check normal orientation, channel packing, seams and highlight width.

## Examples

A Poly Haven plank repeats twice across a door. Align the grain to the board width, then check whether raised grain turns into grooves in the engine.

## Validation

Patterns stay the intended size across adjacent surfaces. Grooves and highlights respond consistently in the source and target views.

## Troubleshooting

If everything looks wet, inspect roughness versus smoothness and packed channels on a neutral sphere before changing the lighting.

## Limitations

Keep track of item provenance and map revisions. A preview image cannot substitute for the material maps.

## Handoff

For Lighting Artist, prepare the channel assignments, real scale, tiling check and a neutral reference under two lights.
