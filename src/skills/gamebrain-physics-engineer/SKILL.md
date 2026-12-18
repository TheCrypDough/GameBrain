---
name: gamebrain-physics-engineer
description: "Use when a collision, constraint or moving contact behaves differently across frame rates."
metadata:
  author: GameBrain
  version: "1.2.0"
  tags: [gamebrain, engineering, physics-engineer]
  handoff: performance-qa-specialist
---

# Separate simulation stability from frame pacing

## Purpose

Specify units, collision layers, constraints and time steps. Test stability and repeatability at different frame rates.

## Prerequisites

Units, time step, solver settings, collider layers, initial state and expected contact or constraint.

## Instructions

1. Trace the object and solid immediately before and after each physics step. Compare swept travel against thickness and record contacts, collision mode and displayed positions including interpolation. Leave the solver unnamed until verified.
2. Repeat slowly. Then keep the original speed, physics step and inputs fixed and vary only the display cadence. A crossing without contact suggests a simulation miss. A recorded impact and rebound between shown frames suggests a display skip.

## Examples

A suspended lamp passes through a wall only on a slow frame. Compare fixed-step motion with the rendered pose and verify the expected layer pair.

[Watch the solver and the picture separately](references/practice.md)

## Validation

Align each displayed sample with its source simulation ticks. Identify the first disagreement and check it on the affected device without assuming the cause.

### First checks

Separate a missed physics collision from a visual frame skip.

- **The crossing** Overlay the swept segment for the first physics step that spans the surface. If both endpoints clear the solid and no impact is logged, inspect the collision pair and continuous detection.
- **The displayed frames** Overlay the two displayed poses around the suspected miss with every intervening physics pose. A bounce visible only in the physics trace points to presentation.

## Troubleshooting

If behavior varies, isolate step scheduling, collider scale and high-speed contact before increasing solver work across the scene.

## Limitations

State the tested solver and platform. Matching a few samples does not establish cross-machine determinism.

## Handoff

For Performance QA Specialist, prepare the minimal scene, clock assumptions, contact trace, tolerances and worst frame cost.
