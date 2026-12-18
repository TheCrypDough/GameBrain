---
name: gamebrain-monogame-specialist
description: "Use when a MonoGame input or animation changes with frame rate, resolution or target platform."
metadata:
  author: GameBrain
  version: "1.0.1"
  tags: [gamebrain, engineering, monogame-specialist]
  handoff: input-and-readability-specialist
---

# Separate a MonoGame update from drawing

## Purpose

Trace content pipeline, Update and Draw. Compare frame timing and input on two display sizes.

## Prerequisites

Framework and content builder versions, pipeline configuration, time-step settings, input state and target viewport.

## Instructions

1. Map the content asset to its built name and load point. Keep edge-triggered input and simulation in the update path and identify any state changed by drawing.
2. Use a frame ID to count updates per draw. Log elapsed time consumed, input edges and displacement in each update and before and after drawing. Compare one delayed frame to an uninterrupted run of the same elapsed time.

## Examples

A postcard advances twice after a slow frame. Compare previous and current button states per update and inspect any second increment in drawing.

## Validation

An identical timed input changes simulation consistently. Render size affects framing and hit mapping without changing movement speed.

## Troubleshooting

If only a packaged target fails, verify content name casing, pipeline output and platform-specific assets before revising timing logic.

## Limitations

Use the project’s actual framework profile. Separate a desktop observation from evidence on another graphics backend.

## Handoff

For Input and Readability Specialist, prepare the input edge, update and draw trace, viewport mapping and tested target.
