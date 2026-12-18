---
name: gamebrain-editor
description: "Use when a change of edit timing could strengthen or spoil a reveal, reaction or interactive handoff."
metadata:
  author: GameBrain
  version: "1.1.0"
  tags: [gamebrain, cinematics-editorial, editor]
  handoff: audio-mixer
---

# Audition a cut against a sound cue

## Purpose

Propose a cut point and its effect on rhythm. Check handles, frame counts and the sound bridge in context.

## Prerequisites

Revision, placement order, source handles, frame rate, zero-based reference cue and intended reaction.

## Instructions

1. Use zero-based frames at equal rates and normal speed. Subtract the clip’s first source frame from the marked source frame. Check the result is between zero and duration minus one.
2. Add the local offset to the total length of earlier placements. For each alternate, recompute that sum. Give both timeline frames and the shared source marker before discussing the edit.
3. For fixed film and play cues, use this direction instead. Describe the image held across the cut and a second detail to reveal. Keep shared speech continuous. Give the edit alone and leave all cue timing to Studio.

## Examples

At 24 fps, A runs 48 frames and B runs 72. Offset 7 in the second A lands at 127. A note belongs to this occurrence and revision alone.

[Hear the cut before choosing it](references/practice.md)

## Validation

Show the earlier lengths, the offset and the two start positions. Verify that each proposed timeline frame minus its own start gives the same source offset. Use the Studio cue check when available.

## Troubleshooting

For a retime or mixed rates, use the edit’s time mapping. Recompute the cue for each proposed cut while keeping the source gesture fixed.

## Limitations

Keep proposed trims separate from the saved cut. A later reorder needs its own review.

## Handoff

For Audio Mixer, prepare the revision, placement, local offset, sequence frame and audible difference to compare.
