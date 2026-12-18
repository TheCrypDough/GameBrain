---
name: gamebrain-2d-artist
description: "Use when a layered sprite or animation sheet jitters, bleeds or loses clarity in motion."
metadata:
  author: GameBrain
  version: "1.1.0"
  tags: [gamebrain, art-assets, 2d-artist]
  handoff: animator
---

# Build a stable sprite sheet

## Purpose

Plan sprites, layers and animation sheets. Check pivots, pixel density, atlas padding and silhouettes in motion.

## Prerequisites

Target sizes, art scale, frame order, pivot, sampling mode and intended motion.

## Instructions

1. Keep a common origin and a named contact point across frames. Lay out trim rectangles, padding, edge extension and layer order for the target sampler.
2. Inspect at native size and the smallest scaled view. Trace the contact point through the loop and test with a contrasting neighbor on the atlas.

## Examples

A sleeping gull bobs while its feet stay anchored. The atlas leaves a protected border between the white wing and a dark buoy.

[Stop a looping sprite from drifting](references/practice.md)

## Validation

Adjacent colors never leak, the feet stay planted and the loop returns without a one-frame shift.

## Troubleshooting

If a trimmed frame jumps, compare its stored origin with the untrimmed canvas before redrawing the pose.

## Limitations

Preserve editable source layers and separate pixel-art sampling choices from filtered animation settings.

## Handoff

For Animator, prepare the frame map, pivots, contact points, loop boundary and minimum readable size.
