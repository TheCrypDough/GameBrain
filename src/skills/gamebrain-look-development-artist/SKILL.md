---
name: gamebrain-look-development-artist
description: "Use when a stylized or realistic surface changes unexpectedly between reference lighting, a film shot and a playable view."
metadata:
  author: GameBrain
  version: "1.0.0"
  tags: [gamebrain, technical-art, look-development-artist]
  handoff: lighting-artist
---

# Separate a material problem from a lighting problem

## Purpose

Compare material response under controlled lights and shot conditions, then specify what must survive a real-time approximation.

## Prerequisites

One subject, visual target, reference illumination, working color settings and the delivery camera or display.

## Instructions

1. Lock camera, exposure and view transform. Include a neutral reference and compare the subject under a broad light and a raking light.
2. Vary one surface property at a time. Compare the chosen result with a cheaper treatment at gameplay distance and identify the first lost cue.
3. For fixed film and play cues, use this direction instead. Compare the last graded shot and first controllable view using the same material. Identify one shift that changes what the viewer reads.

## Examples

A painted helmet turns white at the rim. A neutral swatch clips at the same point, so check exposure before darkening the paint.

[Hold a painted highlight through dusk](references/practice.md)

## Validation

The comparison distinguishes a change in the reference from a change in the surface and names a detail to preserve at distance.

## Troubleshooting

If the two views disagree, restore the neutral setup, match the display transform and disable one effect per comparison.

## Limitations

A proposed lighting comparison is not a measured render or a validated performance budget.

## Handoff

For Lighting Artist, supply the locked reference, a material response to preserve and the angle where it breaks down.
