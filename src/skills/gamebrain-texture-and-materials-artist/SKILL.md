---
name: gamebrain-texture-and-materials-artist
description: "Use when a PBR material looks wrong after tiling or transfer between tools."
metadata:
  author: GameBrain
  version: "1.2.0"
  tags: [gamebrain, art-assets, texture-and-materials-artist]
  handoff: lighting-artist
---

# Match material scale and surface response

## Purpose

Specify PBR texture maps, color spaces and texel density. Check Poly Haven material tiling, normal orientation and scale in the target lighting.

## Prerequisites

Asset origin, physical dimensions, UV coverage, target renderer, channel layout and two lighting conditions.

## Instructions

1. Use one test object, view and grazing light in both tools. Drive roughness directly with a low then high constant. Lower roughness should produce a sharper reflection. If the input is smoothness the direction reverses.
2. Display each packed channel alone. Compare it with the original map, check the binding and linear data import, then restore the packing. Change just one setting at a time.

## Examples

A Poly Haven plank repeats twice across a door. Align the grain to the board width, then check whether raised grain turns into grooves in the engine.

[Distinguish surface relief from baked light](references/practice.md)

## Validation

The intended channel varies the highlight in the expected direction in both views. The map and packing revision are recorded.

### First checks

Find a roughness or packed-mask mismatch between an authoring tool and a game engine.

- **The channel binding** Bypass the packed texture and feed the original roughness into the same slot. If the shine settles, compare the intended channel with the sampled one.
- **The value direction** Try a simple ramp in the material slot. A reversed reflection pattern suggests a gloss or smoothness input. Confirm the slot before inverting any data.

## Troubleshooting

If everything looks wet, inspect roughness versus smoothness and packed channels on a neutral sphere before changing the lighting.

## Limitations

Keep track of item provenance and map revisions. A preview image cannot substitute for the material maps.

## Handoff

For Lighting Artist, prepare the channel assignments, real scale, tiling check and a neutral reference under two lights.
