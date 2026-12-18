---
name: gamebrain-2d-artist
description: "Use when a layered sprite or animation sheet jitters, bleeds or loses clarity in motion."
metadata:
  author: GameBrain
  version: "1.2.0"
  tags: [gamebrain, art-assets, 2d-artist]
  handoff: animator
---

# Build a stable sprite sheet

## Purpose

Plan sprites, layers and animation sheets. Check pivots, pixel density, atlas padding and silhouettes in motion.

## Prerequisites

Target sizes, art scale, frame order, pivot, sampling mode and intended motion.

## Instructions

1. Keep the layered artwork and export on transparency. Inspect partially covered edge pixels for a baked background color. Match straight or premultiplied alpha to the renderer. Extend edge color under transparent padding for filtering.
2. Composite the same artwork over each actual background at source size and the smallest displayed size. Compare edge coverage before and after resizing and atlas packing. Check padding and the shared origin across any frames.

## Examples

A sleeping gull bobs while its feet stay anchored. The atlas leaves a protected border between the white wing and a dark buoy.

[Stop a looping sprite from drifting](references/practice.md)

## Validation

The outline stays clean at each size. No halo, neighboring pixels, color fringe or position jump appears.

### First checks

Prepare a transparent painted sprite for contrast and edge checks at several scales.

- **A fringe** Place the transparent edge over flat black and flat white. If the fringe flips, inspect the saved edge color and blend mode before repainting.
- **A size change** Compare a small hand-cleaned export to the automatically reduced one in the target renderer. If only the atlas version frays, isolate packing and filtering.

## Troubleshooting

If a trimmed frame jumps, compare its stored origin with the untrimmed canvas before redrawing the pose.

## Limitations

Preserve editable source layers and separate pixel-art sampling choices from filtered animation settings.

## Handoff

For Animator, prepare the frame map, pivots, contact points, loop boundary and minimum readable size.
