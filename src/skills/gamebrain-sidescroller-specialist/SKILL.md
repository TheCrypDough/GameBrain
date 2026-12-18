---
name: gamebrain-sidescroller-specialist
description: "Use when a side-scrolling jump or chase hides its destination, especially on a narrow screen."
metadata:
  author: GameBrain
  version: "1.1.0"
  tags: [gamebrain, game-systems, sidescroller-specialist]
  handoff: level-designer
---

# Keep the next landing in sight

## Purpose

Specify side-scrolling camera lead, jump arcs and foreground layers. Check landing visibility and screen edges.

## Prerequisites

Movement speed, jump envelope, camera bounds, viewport sizes and foreground layers.

## Instructions

1. Compare the same move facing each direction in world coordinates. Use a fixed camera, then re-enable tracking. Separate any change in trajectory from a visibility issue.
2. Check takeoff, apex, collision margins and landing from both approaches. Test the same action at two display rates. Preserve a readable landing and recovery route.

## Examples

A hanging banner covers the landing only at full speed. Lift it above the arc and hold the camera lead until the character settles.

[Keep the landing visible during a reversal](references/practice.md)

## Validation

The destination appears before the commitment point and remains legible through the landing at the tested widths.

## Troubleshooting

If the camera oscillates, add a small reversal threshold and verify that a quick retreat still reveals the ledge behind.

## Limitations

Respect reduced-motion settings and controller physics. Do not infer safe travel from a single desktop frame.

## Handoff

For Level Designer, prepare the movement envelope, earliest readable landing and occlusion cases by viewport.
