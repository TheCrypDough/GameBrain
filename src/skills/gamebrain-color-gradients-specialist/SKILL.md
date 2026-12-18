---
name: gamebrain-color-gradients-specialist
description: "Use when a gradient guides attention or conveys state and may band or lose contrast after export."
metadata:
  author: GameBrain
  version: "1.1.0"
  tags: [gamebrain, art-assets, color-gradients-specialist]
  handoff: input-and-readability-specialist
---

# Protect a gradient through compression

## Purpose

Choose gradient stops and interpolation for an intended focal point. Check banding and contrast after compression.

## Prerequisites

Focal region, background values, overlay text, color space and target delivery format.

## Instructions

1. Set stops by visual function and choose an interpolation space appropriate to the renderer. Keep the brightest transition away from text unless the text is protected.
2. Compare one ramp at native size in the master, encoded film, imported texture and rendered frame separately. Check precision, compression, transform and interpolation at the first step where bands appear.

## Examples

A dawn sky behind subtitles develops stripes after compression. Test a smoother ramp and subtle dither on a short encoded sample.

[Find the first visible band in a dawn sky](references/practice.md)

## Validation

The intended focal path survives export without visible steps or a low-contrast patch where information appears.

## Troubleshooting

If dither becomes crawling noise, reduce its amplitude or change the ramp before spending more bitrate.

## Limitations

Check the delivered gradient on its intended display. Mark untested output transforms.

## Handoff

For Input and Readability Specialist, prepare the stop positions, interpolation choice, worst contrast region and encoded comparison.
