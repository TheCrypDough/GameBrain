---
name: gamebrain-lip-sync-implementation-specialist
description: "Use when a timed performance must drive a facial rig or sprite sequence through export."
metadata:
  author: GameBrain
  version: "1.0.1"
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

A mouth closes for the start of “map” before opening into the vowel. Keep the final closure visible even when a smile control is active.

## Validation

Closures survive interpolation, rests return to a natural pose and exported early and late markers have no unexplained accumulating drift.

## Troubleshooting

For a constant shift inspect trim and preroll. For growing drift compare frame rates and sample conversions before editing individual poses.

## Limitations

A waveform alone cannot determine a final expression. Preserve approved performance and report unsupported controls.

## Handoff

For Lip-Sync Timing Specialist, prepare the export rate, control mapping, tested closures and early versus late timing differences.
