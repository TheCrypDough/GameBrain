---
name: gamebrain-lip-sync-timing-specialist
description: "Use when a spoken take needs closure and pause markers or a diagnosis of lip-sync drift."
metadata:
  author: GameBrain
  version: "1.0.0"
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

At 48 kHz a closure 24,000 samples after the start is half a second in. At 24 fps that is frame 12 before adding the placement offset.

## Validation

Report both endpoints and the signed offset in frames and milliseconds. If no tolerance is supplied, leave acceptance undecided.

## Troubleshooting

For a common shift, check trim, placement and preroll. A third landmark can expose an interior discrepancy. Keep unrounded source times.

## Limitations

A text transcript alone cannot establish timing. Keep measured markers separate from estimated mouth movement.

## Handoff

For Lip-Sync Implementation Specialist, prepare the take reference, source times, placement offsets, closure frames and drift pattern.
