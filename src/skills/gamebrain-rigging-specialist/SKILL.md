---
name: gamebrain-rigging-specialist
description: "Use when a character deforms poorly, slips on contact or needs an animation retarget."
metadata:
  author: GameBrain
  version: "1.2.1"
  tags: [gamebrain, technical-art, rigging-specialist]
  handoff: animator
---

# Protect a joint through an extreme pose

## Purpose

Define skeleton, joint limits, skin weights and controls. Check a challenging pose and a retargeted clip.

## Prerequisites

Rest skeleton, joint axes, bind matrices, deformation weights, constraint order, source and target proportions and a short pose that exposes the failure.

## Instructions

1. Compare the driven joint, its target, parent and attached prop in the same world space on the switch frame. Include local offsets, rotation order and constraint influence. Match the incoming control to the outgoing pose before transferring weight.
2. Run the switch both ways. Step through one frame before, on and after each handoff. Check that the contact point, joint orientation and attached prop remain continuous. Then test the return to rest.
3. For fixed film and play cues, use this direction instead. Give both versions a common support point. Show one additional joint movement while keeping the contact planted.

## Examples

A wrist folds during a reach. Separate forearm twist from the wrist hinge and inspect the same sleeve with the hand rotated both ways.

[Keep an elbow stable under load](references/practice.md)

## Validation

Both directions preserve the intended pose at the switch without a snap, scale change or sliding contact.

### First checks

Find a joint or contact jump during a switch between free and constrained animation.

- **The incoming target** Snap a duplicate target to the outgoing joint pose including its offset. If the jump goes away, repair the match before changing any animation keys.
- **The attachment** Keep the affected joint fixed across the switch on a copy. If the contact still moves, compare parent transforms and constraint weights at the handoff.

## Troubleshooting

If a limb jumps, compare root transforms and joint orientation in the bind pose with constraints disabled on a copy. Rotate one joint at a time to separate a flipped axis from a collapsing skin fold. Restore the parent space, then the pole target and the remaining constraints. Paint weights only after the chain holds its expected orientation at both extremes.

## Limitations

Preserve the approved skeleton and original clip. Flag any required hierarchy change for dependent animations.

## Handoff

For Animator, prepare the control map, rest assumptions, extreme pose, retarget result and joints needing care.
