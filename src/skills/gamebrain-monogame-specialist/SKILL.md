---
name: gamebrain-monogame-specialist
description: "Use when a MonoGame input or animation changes with frame rate, resolution or target platform."
metadata:
  author: GameBrain
  version: "1.1.0"
  tags: [gamebrain, engineering, monogame-specialist]
  handoff: input-and-readability-specialist
---

# Separate a MonoGame update from drawing

## Purpose

Trace content pipeline, Update and Draw. Compare frame timing and input on two display sizes.

## Prerequisites

Framework and content builder versions, pipeline configuration, time-step settings, input state and target viewport.

## Instructions

1. Use draw boundaries to count simulation updates between pictures. For each update log consumed time, input edges and displacement. Record the same state immediately before and after drawing. Map content issues separately to built assets.
2. Compare one deliberately delayed frame to a steady run over equal elapsed time. Extra normal steps suggest catch-up. A larger single step or motion inside draw needs a different probe. Check input is consumed once.

## Examples

A postcard advances twice after a slow frame. Compare previous and current button states per update and inspect any second increment in drawing.

[Separate simulation catch-up from drawing](references/practice.md)

## Validation

An identical timed input changes simulation consistently. Render size affects framing and hit mapping without changing movement speed.

## Troubleshooting

If only a packaged target fails, verify content name casing, pipeline output and platform-specific assets before revising timing logic.

## Limitations

Use the project’s actual framework profile. Separate a desktop observation from evidence on another graphics backend.

## Handoff

For Input and Readability Specialist, prepare the input edge, update and draw trace, viewport mapping and tested target.
