---
name: gamebrain-lip-sync-implementation-specialist
description: "Use when a timed performance must drive a facial rig or sprite sequence through export."
metadata:
  author: GameBrain
  version: "1.0.0"
  tags: [gamebrain, cinematics-editorial, lip-sync-implementation-specialist]
  handoff: lip-sync-timing-specialist
---

# Carry speech closures into a facial rig

## Purpose

Map timed speech to facial controls or sprites. Verify closures and drift after export at the delivery frame rate.

## Prerequisites

Approved audio revision, timed speech events, viseme map, frame rate, trim offset and delivery format.

## Instructions

1. Convert event times once using the delivery clock and declared offset. Set closure, opening and rest targets on available controls while allowing neighboring sounds to blend.
2. Check a short bilabial closure, a sustained vowel and a late pause on the exported result. Compare early and late alignment with the source markers.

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
