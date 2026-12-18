---
name: gamebrain-lip-sync-implementation-specialist
description: "Use when diagnosing a jaw snap, a lost blend shape or facial deformation after retargeting, baking or compression."
metadata:
  author: GameBrain
  version: "1.1.0"
  tags: [gamebrain, cinematics-editorial, lip-sync-implementation-specialist]
  handoff: lip-sync-timing-specialist
---

# Carry speech closures into a facial rig

## Purpose

Map timed speech to facial controls or sprites. Verify closures and drift after export at the delivery frame rate.

## Prerequisites

Approved audio revision, timed speech events, viseme map, frame rate, trim offset and delivery format.

## Instructions

1. Keep approved speech markers fixed. Compare the control values on either side of the first bad frame in the authoring file and the delivered result. Check the clock and offset once.
2. Isolate the mouth movement, then layer expressions back one at a time. Compare blend weights, joint transforms, sampling and compression at that frame before naming a cause. Retest a closure, vowel and pause.

## Examples

The mouth closes on time in both versions. Mute the smile layer on a duplicate rig. Compare jaw rotation and lip seal across the first bad export frame. Bring back cheek and lip controls separately before changing the bake.

[Isolate a lip seal broken by a smile](references/practice.md)

## Validation

Closures survive interpolation, rests return to a natural pose and exported early and late markers have no unexplained accumulating drift.

## Troubleshooting

For a constant shift inspect trim and preroll. For growing drift compare frame rates and sample conversions before editing individual poses.

## Limitations

A waveform alone cannot determine a final expression. Preserve approved performance and report unsupported controls.

## Handoff

For Lip-Sync Timing Specialist, prepare the export rate, control mapping, tested closures and early versus late timing differences.
