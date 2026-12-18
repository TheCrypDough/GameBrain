---
name: gamebrain-rendering-and-shader-specialist
description: "Use when a shader pass, sampling method or material changes cost or breaks appearance at the target resolution."
metadata:
  author: GameBrain
  version: "1.2.0"
  tags: [gamebrain, technical-art, rendering-and-shader-specialist]
  handoff: performance-qa-specialist
---

# Isolate a costly render pass

## Purpose

Identify the target render path, material features and frame budget. Isolate a costly pass and specify a reproducible visual comparison.

## Prerequisites

Target renderer and version, resolution, repeatable view, hardware, baseline and expected image.

## Instructions

1. Record a baseline on the affected hardware. Keep the same camera path, light, scale, seed and resolution. Compare a constant roughness, a flat normal map, a filter change and a temporal sampling change in separate replays.
2. Restore the baseline between runs. Compare the first unstable highlight across frames and against the reference device. A change that suppresses the symptom identifies a contributor to test further.

## Examples

For shimmer on a moving roof, repeat a locked camera path. Substitute constant roughness, restore, then remove only the normal detail. Mark where the sparkle disappears before spending more time on antialiasing.

[Separate glitter from missed frames](references/practice.md)

## Validation

Tie every observation to a single changed setting on a named device. Leave causes open where several explanations fit.

### First checks

Isolate a moving surface shimmer that differs across devices.

- **Fine surface detail** Compare one copy with the fine normal layer flattened. If that alone quiets the sparkle, check normal filtering at the problem distance.
- **The sampling history** Repeat the camera move with only temporal accumulation changed. If the glint trails across frames, inspect the motion data and history rejection.

## Troubleshooting

If disabling the feature changes several passes, compare a constant-output variant first and inspect overdraw independently.

## Limitations

Treat unsupported counters and untested hardware as unknown. Do not infer timing from apparent smoothness.

## Handoff

For Performance QA Specialist, prepare the renderer configuration, isolated change, sample range, image differences and suspected bottleneck.
