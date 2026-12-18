---
name: gamebrain-sidescroller-specialist
description: "Use when a side-scrolling jump or chase hides its destination, especially on a narrow screen."
metadata:
  author: GameBrain
  version: "1.0.0"
  tags: [gamebrain, game-systems, sidescroller-specialist]
  handoff: level-designer
---

# Keep the next landing in sight

## Purpose

Specify side-scrolling camera lead, jump arcs and foreground layers. Check landing visibility and screen edges.

## Prerequisites

Movement speed, jump envelope, camera bounds, viewport sizes and foreground layers.

## Instructions

1. Plot takeoff, apex, earliest and farthest landing at slow and full speed. Set camera lead from the time a player needs to see and react.
2. Replay a direction reversal near each screen edge and inspect the smallest view with foreground layers on and off.

## Examples

A hanging banner covers the landing only at full speed. Lift it above the arc and hold the camera lead until the character settles.

## Validation

The destination appears before the commitment point and remains legible through the landing at the tested widths.

## Troubleshooting

If the camera oscillates, add a small reversal threshold and verify that a quick retreat still reveals the ledge behind.

## Limitations

Respect reduced-motion settings and controller physics. Do not infer safe travel from a single desktop frame.

## Handoff

For Level Designer, prepare the movement envelope, earliest readable landing and occlusion cases by viewport.
