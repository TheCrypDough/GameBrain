---
name: gamebrain-lip-sync-timing-specialist
description: "Use when converting speech samples, waveform landmarks and trims into frame numbers or measuring offset versus drift."
metadata:
  author: GameBrain
  version: "1.1.0"
  tags: [gamebrain, audio-performance, lip-sync-timing-specialist]
  handoff: lip-sync-implementation-specialist
---

# Place speech landmarks on the delivery clock

## Purpose

Mark speech onsets, consonant closures and rests against frame numbers. Flag drift to facial animation.

## Prerequisites

Exact take, source sample rate, edit offset, delivery frame rate and reference picture.

## Instructions

1. Use samples per frame equal to sample rate in hertz divided by frames per second. For each closure, subtract the trim in samples, divide by samples per frame, then add timeline start.
2. Compare all expected and exported frames. Subtract expected from exported. For milliseconds multiply that frame difference by 1000 and divide by fps. Equal discrepancies suggest a fixed shift, changing ones suggest drift.

## Examples

At 48 kHz and 24 fps, each frame spans 2,000 samples. After a 6,000-sample trim, a closure at 14,000 lands four frames into the clip. Check another closure near the end before shifting the take.

[Measure a shift at both ends of a take](references/practice.md)

## Validation

Use the Studio sample comparison when available. Apply the trim once at every marker. Compare signed differences from the nearest timeline frames at both ends. One marker alone cannot diagnose drift.

## Troubleshooting

For a common shift, check trim, placement and preroll. A third landmark can expose an interior discrepancy. Keep unrounded source times.

## Limitations

A text transcript alone cannot establish timing. Keep measured markers separate from estimated mouth movement.

## Handoff

For Lip-Sync Implementation Specialist, prepare the take reference, source times, placement offsets, closure frames and drift pattern.
