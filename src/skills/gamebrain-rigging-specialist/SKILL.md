---
name: gamebrain-rigging-specialist
description: "Use when a character deforms poorly, slips on contact or needs an animation retarget."
metadata:
  author: GameBrain
  version: "1.1.0"
  tags: [gamebrain, technical-art, rigging-specialist]
  handoff: animator
---

# Protect a joint through an extreme pose

## Purpose

Define skeleton, joint limits, skin weights and controls. Check a challenging pose and a retargeted clip.

## Prerequisites

Rest pose, units, skeleton hierarchy, joint range, target clip and important contacts.

## Instructions

1. At a control switch, use the same frame and space to compare the driven joint, target and attached prop before and after. Trace parent transforms, offsets, constraint weights and rotation order.
2. Match the incoming control to the outgoing pose before changing influence. Repeat in reverse and scrub adjacent frames. For deformation faults also check skin weights, twist and volume at joint limits.
3. For fixed film and play cues, use this direction instead. Give both versions a common support point. Show one additional joint movement while keeping the contact planted.

## Examples

A wrist folds during a reach. Separate forearm twist from the wrist hinge and inspect the same sleeve with the hand rotated both ways.

[Keep an elbow stable under load](references/practice.md)

## Validation

Returning to rest reproduces the original pose. The retarget keeps intended contacts without drift or an unexpected scale change.

## Troubleshooting

If the whole limb jumps, compare rest orientations and root transforms before touching local skin weights.

## Limitations

Preserve the approved skeleton and original clip. Flag any required hierarchy change for dependent animations.

## Handoff

For Animator, prepare the control map, rest assumptions, extreme pose, retarget result and joints needing care.
