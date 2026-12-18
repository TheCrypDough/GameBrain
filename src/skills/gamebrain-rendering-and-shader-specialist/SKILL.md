---
name: gamebrain-rendering-and-shader-specialist
description: "Use when a shader pass, sampling method or material changes cost or breaks appearance at the target resolution."
metadata:
  author: GameBrain
  version: "1.1.0"
  tags: [gamebrain, technical-art, rendering-and-shader-specialist]
  handoff: performance-qa-specialist
---

# Isolate a costly render pass

## Purpose

Identify the target render path, material features and frame budget. Isolate a costly pass and specify a reproducible visual comparison.

## Prerequisites

Target renderer and version, resolution, repeatable view, hardware, baseline and expected image.

## Instructions

1. Keep camera motion, light, scale, seed and output transform fixed. For flickering glints, isolate specular response, normal detail, texture filtering and temporal sampling in separate runs. Restore between runs.
2. Compare moving edges beside the original on the affected target. Separate warm-up from repeated timings and identify whether a measurement covers CPU, GPU, memory or offline sampling.

## Examples

For shimmer on a moving roof, repeat a locked camera path. Substitute constant roughness, restore, then remove only the normal detail. Mark where the sparkle disappears before spending more time on antialiasing.

[Separate glitter from missed frames](references/practice.md)

## Validation

The comparison identifies a measured cost and visible compromise at the intended resolution. Missing profiler data is explicit.

## Troubleshooting

If disabling the feature changes several passes, compare a constant-output variant first and inspect overdraw independently.

## Limitations

Treat unsupported counters and untested hardware as unknown. Do not infer timing from apparent smoothness.

## Handoff

For Performance QA Specialist, prepare the renderer configuration, isolated change, sample range, image differences and suspected bottleneck.
