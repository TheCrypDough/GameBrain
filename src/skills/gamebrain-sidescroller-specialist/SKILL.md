---
name: gamebrain-sidescroller-specialist
description: "Use when a side-scrolling jump or chase hides its destination, especially on a narrow screen."
metadata:
  author: GameBrain
  version: "1.2.0"
  tags: [gamebrain, game-systems, sidescroller-specialist]
  handoff: level-designer
---

# Keep the next landing in sight

## Purpose

Specify side-scrolling camera lead, jump arcs and foreground layers. Check landing visibility and screen edges.

## Prerequisites

Movement speed, jump envelope, camera bounds, viewport sizes and foreground layers.

## Instructions

1. Replay the same input mirrored left and right. Record launch, apex and landing in world coordinates first with a fixed camera, then with tracking. Compare the reflected paths and collision contacts.
2. Separately mark the first frame the destination is visible before commitment in each replay. If paths match but that frame differs, test camera lead or occlusion. If paths differ, inspect movement or collision first.

## Examples

A hanging banner covers the landing only at full speed. Lift it above the arc and hold the camera lead until the character settles.

[Keep the landing visible during a reversal](references/practice.md)

## Validation

The comparison distinguishes a changed trajectory from a hidden landing. Repeat at a second display rate and narrow width.

### First checks

Distinguish one-sided jump failures from a side-scrolling camera or movement error.

- **The takeoff point** Mark both launches at mirrored world positions. If the first mismatch is already in the launch velocity, keep the camera locked while checking input and motion.
- **The first clear view** Freeze both runs at the last frame when the player could still adjust. If just one landing is hidden, mirror the camera lead and repeat the test.

## Troubleshooting

If the camera oscillates, add a small reversal threshold and verify that a quick retreat still reveals the ledge behind.

## Limitations

Respect reduced-motion settings and controller physics. Do not infer safe travel from a single desktop frame.

## Handoff

For Level Designer, prepare the movement envelope, earliest readable landing and occlusion cases by viewport.
