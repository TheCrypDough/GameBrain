---
name: gamebrain-paper-cutout-animator
description: "Use when a paper puppet or cutout rig tears at a hinge or crosses another layer during an action."
metadata:
  author: GameBrain
  version: "1.0.0"
  tags: [gamebrain, technical-art, paper-cutout-animator]
  handoff: rigging-specialist
---

# Articulate a layered paper figure

## Purpose

Animate overlapping flat parts without revealing unwanted gaps. Preserve the hinge, paper edge and front-to-back order through a gesture.

## Prerequisites

Separate part outlines, attachment points, front-to-back stack, pose limits and the camera framing.

## Instructions

1. Choose a root. Place each pivot inside covered material and give a neutral pose. Specify the underlap behind each joint.
2. Trace the widest gesture. Mark the frame for each layer swap, a replacement shape and a return to the starting stack.

## Examples

A paper fox tips its hat. The ear sits behind the brim until frame 8. Swap the paw in front on frame 9 while its wrist remains under the cuff.

[Kite handler](references/practice.md)

## Validation

Show the extreme over a contrasting background. Scrub backward through each swap and check the starting stack.

## Troubleshooting

Extend the hidden overlap or redraw a bent part before moving a visible seam.

## Limitations

Keep physical handling clearance separate from a digital pivot test.

## Handoff

For Rigging Specialist, give the pivot hierarchy, covered area and first pose that needs a replacement.
