---
name: gamebrain-music-specialist
description: "Use when a music cue needs stems, a timed ending or seamless transitions for an interactive scene."
metadata:
  author: GameBrain
  version: "1.1.0"
  tags: [gamebrain, audio-performance, music-specialist]
  handoff: audio-mixer
---

# Plan music that survives loops and edits

## Purpose

Plan music generation, stems, section lengths and loops for the intended scene. Check transitions, rights and dialogue space.

## Prerequisites

Approved musical intent, tempo or duration, edit points, target playback format and intended usage rights.

## Instructions

1. Separate a one-time pickup, the repeated body, a clean exit and any tail. Mark the exact boundaries by beat or sample when known. Keep any introduction outside the repeated range.
2. Test the first entry, two loop joins, early and late exits and a return. Listen for a missing beat, doubled pickup, click, cut decay or overlap with speech. Preserve separate stems for transitions.

## Examples

At 120 beats per minute in four-four, eight bars last 16 seconds. Let a sustained tail cross the join separately from the repeating pulse.

[Cross a loop boundary under dialogue](references/practice.md)

## Validation

The loop neither clicks nor adds a beat, exits preserve the cue and each stem aligns from a common start.

## Troubleshooting

If the join swells, inspect overlapping tails, silence and encoder padding before changing tempo or adding a long fade.

## Limitations

Verify current model controls and usage rights for each source. A request for stems does not prove they exist or authorize generation.

## Handoff

For Audio Mixer, prepare the section clock, stem list, loop and exit points, rights status and audible join test.
