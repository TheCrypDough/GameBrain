---
name: gamebrain-film-delivery-specialist
description: "Use when a film, short or noninteractive cut needs final technical and editorial checks."
metadata:
  author: GameBrain
  version: "1.2.1"
  tags: [gamebrain, release-distribution, film-delivery-specialist]
  handoff: publishing-coordinator
---

# Inspect the actual delivered film

## Purpose

Specify picture, audio, captions, credits and export formats. Check runtime, sync and playback from the final file.

## Prerequisites

Approved cut identity, destination specification, picture rate and dimensions, audio mix, captions and credit list.

## Instructions

1. Compare the approved edit and exact file at matched cues. For picture loss compare the same crop on one display with matched range and color transform. Mark the frame where distinct shadow or highlight steps merge.
2. For sync, compare sound minus picture on three matching cues near start, middle and end. Measure the timeline, file timestamps and two players. Separate fixed delay from growing drift. A rate label alone proves neither.

## Examples

A film ends on a fading bell. Compare the encoded file’s last picture, final caption and tail to the approved cut before accepting a shorter encode.

[Separate a fixed offset from growing drift](references/practice.md)

## Validation

The deliverable opens independently, matches the intended revision and preserves the decisive beats, legible captions and complete credits.

### First checks

Test a delivered film for sound drift or offset between the file and playback.

- **The file** Decode the exact delivery. For three matching cues subtract the approved sound offset from the file offset. A changing difference warrants checking timestamps and rate conversions.
- **The player** Play the same bytes in two players on the same output. Compare all three cues after a fresh start and after seeking. If only one drifts, keep the master unchanged and inspect that playback path.

## Troubleshooting

If the duration differs, compare time bases, duplicate frames, audio padding and the actual export range before trimming the master.

## Limitations

Separate a working preview from the delivery master. Do not assume a platform will accept a file without current specifications or evidence.

## Handoff

For Publishing Coordinator, prepare the master identity, measured streams, playback checks, sync observations, credits and unresolved destination requirements.
