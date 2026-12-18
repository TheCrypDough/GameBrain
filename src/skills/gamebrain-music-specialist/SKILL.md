---
name: gamebrain-music-specialist
description: "Use when a music cue needs stems, a timed ending or seamless transitions for an interactive scene."
metadata:
  author: GameBrain
  version: "1.0.0"
  tags: [gamebrain, audio-performance, music-specialist]
  handoff: audio-mixer
---

# Plan music that survives loops and edits

## Purpose

Plan music generation, stems, section lengths and loops for the intended scene. Check transitions, rights and dialogue space.

## Prerequisites

Approved musical intent, tempo or duration, edit points, target playback format and intended usage rights.

## Instructions

1. Set section lengths from tempo and bar count or fixed picture time. Separate pulse, harmony, melody and tails so dialogue and transitions can change independently.
2. Test two loop joins, an early exit and a return with the melody muted. Compare any supplied Google music or Eleven Music take against the same timing plan.

## Examples

At 120 beats per minute in four-four, eight bars last 16 seconds. Let a sustained tail cross the join separately from the repeating pulse.

## Validation

The loop neither clicks nor adds a beat, exits preserve the cue and each stem aligns from a common start.

## Troubleshooting

If the join swells, inspect overlapping tails, silence and encoder padding before changing tempo or adding a long fade.

## Limitations

Verify current model controls and usage rights for each source. A request for stems does not prove they exist or authorize generation.

## Handoff

For Audio Mixer, prepare the section clock, stem list, loop and exit points, rights status and audible join test.
