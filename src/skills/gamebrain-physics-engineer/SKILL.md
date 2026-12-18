---
name: gamebrain-physics-engineer
description: "Use when a collision, constraint or moving contact behaves differently across frame rates."
metadata:
  author: GameBrain
  version: "1.0.0"
  tags: [gamebrain, engineering, physics-engineer]
  handoff: performance-qa-specialist
---

# Separate simulation stability from frame pacing

## Purpose

Specify units, collision layers, constraints and time steps. Test stability and repeatability at different frame rates.

## Prerequisites

Units, time step, solver settings, collider layers, initial state and expected contact or constraint.

## Instructions

1. Set a small reproducible scene with one moving body and a clear reference. Record integration rate, render interpolation, layer masks and the constrained degrees of freedom.
2. Replay the same timed input at two render rates with a fixed simulation step and a controlled delay. Compare position, contact order, penetration and settling time.

## Examples

A suspended lamp passes through a wall only on a slow frame. Compare fixed-step motion with the rendered pose and verify the expected layer pair.

## Validation

The outcome stays within declared tolerances, no contact is silently missed and energy does not grow without a force or intended input.

## Troubleshooting

If behavior varies, isolate step scheduling, collider scale and high-speed contact before increasing solver work across the scene.

## Limitations

State the tested solver and platform. Matching a few samples does not establish cross-machine determinism.

## Handoff

For Performance QA Specialist, prepare the minimal scene, clock assumptions, contact trace, tolerances and worst frame cost.
