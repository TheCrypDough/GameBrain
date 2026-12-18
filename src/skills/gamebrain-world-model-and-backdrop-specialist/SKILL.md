---
name: gamebrain-world-model-and-backdrop-specialist
description: "Use when a backdrop or world-model exploration may drift during a camera move or playable return."
metadata:
  author: GameBrain
  version: "1.2.0"
  tags: [gamebrain, technical-art, world-model-and-backdrop-specialist]
  handoff: terrain-generation-specialist
---

# Check whether a generated space holds together

## Purpose

Plan a world model or backdrop using stable landmarks, depth and parallax. Check spatial consistency after camera motion or a Project Genie exploration.

## Prerequisites

Authorized reference views, intended camera path, foreground interactions and the landmarks that must survive.

## Instructions

1. Build the foreground silhouette, walkable edges and newly exposed side and back surfaces in real geometry. Leave distant views with negligible parallax on a flat plate. Use separate collision for interactive surfaces.
2. Move from the original view to both limits of travel and back. Check the horizon, relative movement and gaps where one object uncovers another. Build a crude depth proxy before committing to detail.

## Examples

A gull sign stays above the shop during a pan but changes doors after a walk back. Build the shopfront as fixed geometry and retain the skyline as reference.

[Let a camera lean around a quay](references/practice.md)

## Validation

The whole allowed camera path preserves contact, depth and sightlines. One convincing still is insufficient.

### First checks

Decide which parts of a flat generated view need real depth for a moving camera.

- **A lateral move** Slide the camera sideways to the widest allowed offset without rotating it. Build out the near edges that reveal a gap or stretch the plate.
- **The closest pass** Move to the nearest allowed viewpoint. Replace the plate where contact, occlusion or cross-screen motion must agree with an object the player can reach.

## Troubleshooting

If a landmark mutates, shorten the move to find the first divergence and replace only the unstable depth layer.

## Limitations

Treat Project Genie or other generated exploration as reference unless usable output, rights and persistence are independently established.

## Handoff

For Terrain Generation Specialist, prepare the landmark map, route failures, protected geometry and acceptable backdrop regions.
