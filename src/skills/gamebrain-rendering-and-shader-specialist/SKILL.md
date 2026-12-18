---
name: gamebrain-rendering-and-shader-specialist
description: "Use when a material or render feature may exceed a frame or offline render budget."
metadata:
  author: GameBrain
  version: "1.0.0"
  tags: [gamebrain, technical-art, rendering-and-shader-specialist]
  handoff: performance-qa-specialist
---

# Isolate a costly render pass

## Purpose

Identify the target render path, material features and frame budget. Isolate a costly pass and specify a reproducible visual comparison.

## Prerequisites

Target renderer and version, resolution, repeatable view, hardware, baseline and expected image.

## Instructions

1. Set a fixed camera, movement, seed and output transform. Separate warm-up, CPU submission, GPU work and offline sampling where measurable.
2. Change one pass or shader feature at a time. Compare multiple warmed samples and inspect motion, edges, shadows and transparency beside the baseline.

## Examples

Disable only screen distortion on a rainy window. If the frame cost drops, retest a smaller distortion buffer while watching the frame edges.

## Validation

The comparison identifies a measured cost and visible compromise at the intended resolution. Missing profiler data is explicit.

## Troubleshooting

If disabling the feature changes several passes, compare a constant-output variant first and inspect overdraw independently.

## Limitations

Treat unsupported counters and untested hardware as unknown. Do not infer timing from apparent smoothness.

## Handoff

For Performance QA Specialist, prepare the renderer configuration, isolated change, sample range, image differences and suspected bottleneck.
