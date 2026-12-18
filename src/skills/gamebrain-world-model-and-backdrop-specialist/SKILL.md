---
name: gamebrain-world-model-and-backdrop-specialist
description: "Use when a backdrop or world-model exploration may drift during a camera move or playable return."
metadata:
  author: GameBrain
  version: "1.0.1"
  tags: [gamebrain, technical-art, world-model-and-backdrop-specialist]
  handoff: terrain-generation-specialist
---

# Check whether a generated space holds together

## Purpose

Plan a world model or backdrop using stable landmarks, depth and parallax. Check spatial consistency after camera motion or a Project Genie exploration.

## Prerequisites

Authorized reference views, intended camera path, foreground interactions and the landmarks that must survive.

## Instructions

1. Mark near, middle and far anchors plus the horizon. Predict changes in occlusion and parallax for a small translation, a turn and the route back.
2. Start with a near proxy for occlusion and parallax. Add geometry only where a flat layer visibly fails on the actual path. Keep stable distant material on the backdrop. Check the return view.

## Examples

A gull sign stays above the shop during a pan but changes doors after a walk back. Build the shopfront as fixed geometry and retain the skyline as reference.

## Validation

The path preserves important entrances and usable depth. Essential interactions have independent collision and repeatable placement.

## Troubleshooting

If a landmark mutates, shorten the move to find the first divergence and replace only the unstable depth layer.

## Limitations

Treat Project Genie or other generated exploration as reference unless usable output, rights and persistence are independently established.

## Handoff

For Terrain Generation Specialist, prepare the landmark map, route failures, protected geometry and acceptable backdrop regions.
