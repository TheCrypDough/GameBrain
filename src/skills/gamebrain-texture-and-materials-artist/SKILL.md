---
name: gamebrain-texture-and-materials-artist
description: "Use when a PBR material looks wrong after tiling or transfer between tools."
metadata:
  author: GameBrain
  version: "1.1.0"
  tags: [gamebrain, art-assets, texture-and-materials-artist]
  handoff: lighting-artist
---

# Match material scale and surface response

## Purpose

Specify PBR texture maps, color spaces and texel density. Check Poly Haven material tiling, normal orientation and scale in the target lighting.

## Prerequisites

Asset origin, physical dimensions, UV coverage, target renderer, channel layout and two lighting conditions.

## Instructions

1. Trace the affected property from the original file into the shader. For packed masks view each channel alone. Check the actual channel, linear data import and whether the target expects roughness or its inverse.
2. Use one test object under the same grazing light. Compare a known constant against the isolated map, then restore the packed version. Change only one binding or interpretation at a time.

## Examples

A Poly Haven plank repeats twice across a door. Align the grain to the board width, then check whether raised grain turns into grooves in the engine.

[Distinguish surface relief from baked light](references/practice.md)

## Validation

Patterns stay the intended size across adjacent surfaces. Grooves and highlights respond consistently in the source and target views.

## Troubleshooting

If everything looks wet, inspect roughness versus smoothness and packed channels on a neutral sphere before changing the lighting.

## Limitations

Keep track of item provenance and map revisions. A preview image cannot substitute for the material maps.

## Handoff

For Lighting Artist, prepare the channel assignments, real scale, tiling check and a neutral reference under two lights.
