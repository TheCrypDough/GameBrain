---
name: gamebrain-first-person-shooter-specialist
description: "Use when a first-person game needs more legible aiming feedback, movement or camera response."
metadata:
  author: GameBrain
  version: "1.2.0"
  tags: [gamebrain, game-systems, first-person-shooter-specialist]
  handoff: input-and-readability-specialist
---

# Tune first-person comfort and feedback

## Purpose

Focus on first-person game camera comfort, field of view, fictional effects and input latency. Check motion settings and legibility.

## Prerequisites

Device, field-of-view convention, display shape, input method and comfort settings.

## Instructions

1. In a fixed toy scene, draw the view ray from the camera through the cursor to its first hit. Separately trace the game effect from the object that emits it toward that aim point. Mark the first visible obstruction on each path.
2. Repeat beside nearby scenery and in the open with unchanged collisions. A clear view and blocked effect path can coexist. Check offsets if the paths still disagree in the open.

## Examples

A paint-star wand lights a floating target. Disable camera shake while leaving the star outline and confirmation sound intact.

[Find a mismatch between reticle and paint](references/practice.md)

## Validation

The target is the destination. Both origins, first contacts and the near and far results are visible in the comparison.

### First checks

Check a close-range discrepancy between the game camera and a toy projectile.

- **Two hit markers** Overlay the two first contacts in different shapes. If scenery catches the second path, preview that obstruction in the aiming feedback.
- **A fixed view** Freeze the camera and shift the toy emitter sideways in a duplicate scene. If only the effect contact changes, inspect the offset and nearby collision.

## Troubleshooting

If the view feels late, compare raw input time, simulation update and presentation before changing sensitivity.

## Limitations

Focus on game camera ergonomics and imaginary effects. A subjective comfort check cannot establish measured latency.

## Handoff

For Input and Readability Specialist, prepare the controlled camera comparison, fallback cue and any unmeasured device conditions.
