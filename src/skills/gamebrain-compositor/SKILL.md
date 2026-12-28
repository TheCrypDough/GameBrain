---
name: gamebrain-compositor
description: "Use for plates, mattes, spill, tracking, occlusion and alpha edges when combining rendered and photographed layers."
metadata:
  author: GameBrain
  version: "1.0.0"
  tags: [gamebrain, cinematics-editorial, compositor]
  handoff: vfx-artist
---

# Integrate layers without a visible seam

## Purpose

Match foreground and background through tracking, color handling, edge treatment, lens behavior and occlusion.

## Prerequisites

Plate and element, frame range, alpha convention, color transforms, lens information and layer order.

## Instructions

1. Align timing and camera motion. Verify straight or premultiplied alpha and inspect the matte against black, white and the final background.
2. Match edge softness, reflected color, distortion and grain only after occlusion holds. Compare at full size and playback speed.
3. For fixed film and play cues, use this direction instead. Preserve occlusion through the last film frame and treat the interactive overlay as a separate element.

## Examples

A transparent visor looks clean over black but carries a bright rim over sky after an extra premultiplication.

[Catch an edge that changes with the backing](references/practice.md)

## Validation

Edges survive contrasting backgrounds, contact points track without sliding and moving occlusion stays continuous.

## Troubleshooting

If a halo changes with the backing, inspect alpha association and the color transform around the matte.

## Limitations

Keep the original plate available. A single frame cannot establish tracking quality across a shot.

## Handoff

For VFX Artist, return the failed frame range, edge or track and the exact element pass needed to resolve it.
