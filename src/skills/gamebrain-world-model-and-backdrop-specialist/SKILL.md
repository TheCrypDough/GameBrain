---
name: gamebrain-world-model-and-backdrop-specialist
description: "Use when a background looks flat on a moving camera or a playable view reveals holes in a generated backdrop."
metadata:
  author: GameBrain
  version: "1.3.0"
  tags: [gamebrain, technical-art, world-model-and-backdrop-specialist]
  handoff: terrain-generation-specialist
---

# Check whether a generated space holds together

## Purpose

Plan a world model or backdrop using stable landmarks, depth and parallax. Check spatial consistency after camera motion or a Project Genie exploration.

## Prerequisites

Authorized reference views, intended camera path, foreground interactions and the landmarks that must survive.

## Instructions

1. Repeat the same camera move. Test a rough foreground proxy against a distant plate. A lateral move should shift nearer edges farther across the image than distant ones. Reserve flat art for negligible parallax.
2. Use real geometry for close silhouettes, walkable edges and exposed sides or backs. Keep collision separate. Replay the entire move to both limits and back. Check relative travel, horizon and gaps where surfaces appear.

## Examples

A gull sign stays above the shop during a pan but changes doors after a walk back. Build the shopfront as fixed geometry and retain the skyline as reference.

[Let a camera lean around a quay](references/practice.md)

## Validation

The whole allowed camera path preserves contact, depth and sightlines. One convincing still is insufficient.

### First checks

Test the depth of flat scenery behind foreground objects during a moving camera shot.

- **A lateral move** Slide the camera sideways to the widest allowed offset without rotating it. Build out the near edges that reveal a gap or stretch the plate.
- **The closest pass** Move to the nearest allowed viewpoint. Replace the plate where contact, occlusion or cross-screen motion must agree with an object the player can reach.

## Troubleshooting

If a landmark mutates, shorten the move to find the first divergence and replace only the unstable depth layer.

## Limitations

Treat Project Genie or other generated exploration as reference unless usable output, rights and persistence are independently established.

## Handoff

For Terrain Generation Specialist, prepare the landmark map, route failures, protected geometry and acceptable backdrop regions.
