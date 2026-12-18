---
name: gamebrain-world-model-and-backdrop-specialist
description: "Use when a backdrop or world-model exploration may drift during a camera move or playable return."
metadata:
  author: GameBrain
  version: "1.1.0"
  tags: [gamebrain, technical-art, world-model-and-backdrop-specialist]
  handoff: terrain-generation-specialist
---

# Check whether a generated space holds together

## Purpose

Plan a world model or backdrop using stable landmarks, depth and parallax. Check spatial consistency after camera motion or a Project Genie exploration.

## Prerequisites

Authorized reference views, intended camera path, foreground interactions and the landmarks that must survive.

## Instructions

1. Mark near, middle and far anchors plus the horizon. Treat stretching as a reported symptom. Use the actual permitted camera motion to test whether perspective, parallax or a newly visible surface is missing.
2. Try a near occluder as a simple proxy. Compare it with the original view and a flat distant plate through the lean, turn and return. Add geometry only where the view exposes depth or reveals background.

## Examples

A gull sign stays above the shop during a pan but changes doors after a walk back. Build the shopfront as fixed geometry and retain the skyline as reference.

[Let a camera lean around a quay](references/practice.md)

## Validation

The path preserves important entrances and usable depth. Essential interactions have independent collision and repeatable placement.

## Troubleshooting

If a landmark mutates, shorten the move to find the first divergence and replace only the unstable depth layer.

## Limitations

Treat Project Genie or other generated exploration as reference unless usable output, rights and persistence are independently established.

## Handoff

For Terrain Generation Specialist, prepare the landmark map, route failures, protected geometry and acceptable backdrop regions.
