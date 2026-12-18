---
name: gamebrain-color-gradients-specialist
description: "Use when a gradient guides attention or conveys state and may band or lose contrast after export."
metadata:
  author: GameBrain
  version: "1.2.1"
  tags: [gamebrain, art-assets, color-gradients-specialist]
  handoff: input-and-readability-specialist
---

# Protect a gradient through compression

## Purpose

Choose gradient stops and interpolation for an intended focal point. Check banding and contrast after compression.

## Prerequisites

Focal region, background values, overlay text, color space and target delivery format.

## Instructions

1. Keep the brightest change clear of text. Match the display and scale. Compare the same crop through each intermediate stage to the encoded film and imported game texture.
2. Mark the first visible band on each path. Change one of precision, compression, interpolation or output transform per test. Recheck delivery against the smooth master before repainting.

## Examples

A dawn sky behind subtitles develops stripes after compression. Test a smoother ramp and subtle dither on a short encoded sample.

[Find the first visible band in a dawn sky](references/practice.md)

## Validation

The intended focal path survives export without visible steps or a low-contrast patch where information appears.

### First checks

Trace visible gradient bands or stripes across the master, game and encoded film.

- **The first step** Place the same crop from the master, the intermediate export and the decoded video side by side. If the first step appears after encoding, compare bit depth and compression.
- **The game path** View the original ramp and imported texture at the same size with post effects off. Compare import precision first. Restore the display transform separately.

## Troubleshooting

If dither becomes crawling noise, reduce its amplitude or change the ramp before spending more bitrate.

## Limitations

Check the delivered gradient on its intended display. Mark untested output transforms.

## Handoff

For Input and Readability Specialist, prepare the stop positions, interpolation choice, worst contrast region and encoded comparison.
