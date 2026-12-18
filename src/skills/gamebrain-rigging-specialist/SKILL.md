---
name: gamebrain-rigging-specialist
description: "Use when a character deforms poorly, slips on contact or needs an animation retarget."
metadata:
  author: GameBrain
  version: "1.0.0"
  tags: [gamebrain, technical-art, rigging-specialist]
  handoff: animator
---

# Protect a joint through an extreme pose

## Purpose

Define skeleton, joint limits, skin weights and controls. Check a challenging pose and a retargeted clip.

## Prerequisites

Rest pose, units, skeleton hierarchy, joint range, target clip and important contacts.

## Instructions

1. Mark parent axes, joint limits, root motion and control spaces. Check normalized influence, twist distribution and unintended weights around the affected joint.
2. Compare a neutral pose, an exaggerated bend and a short retargeted clip. Inspect silhouette, volume, planted contacts and behavior when controls reset.
3. For fixed film and play cues, use this direction instead. Give both versions a common support point. Show one additional joint movement while keeping the contact planted.

## Examples

A wrist folds during a reach. Separate forearm twist from the wrist hinge and inspect the same sleeve with the hand rotated both ways.

## Validation

Returning to rest reproduces the original pose. The retarget keeps intended contacts without drift or an unexpected scale change.

## Troubleshooting

If the whole limb jumps, compare rest orientations and root transforms before touching local skin weights.

## Limitations

Preserve the approved skeleton and original clip. Flag any required hierarchy change for dependent animations.

## Handoff

For Animator, prepare the control map, rest assumptions, extreme pose, retarget result and joints needing care.
