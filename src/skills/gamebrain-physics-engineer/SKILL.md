---
name: gamebrain-physics-engineer
description: "Use when a collision, constraint or moving contact behaves differently across frame rates."
metadata:
  author: GameBrain
  version: "1.1.0"
  tags: [gamebrain, engineering, physics-engineer]
  handoff: performance-qa-specialist
---

# Separate simulation stability from frame pacing

## Purpose

Specify units, collision layers, constraints and time steps. Test stability and repeatability at different frame rates.

## Prerequisites

Units, time step, solver settings, collider layers, initial state and expected contact or constraint.

## Instructions

1. Use a minimal scene with measured geometry, starting velocity, collision masks and step duration. Record positions before and after each simulation tick, contacts and the corresponding displayed frames. Mark unknown settings.
2. Hold the simulation step and input fixed while varying only render cadence. A missing contact across a solid points toward simulation. A valid bounce between shown frames points toward presentation. Verify either with a trace.

## Examples

A suspended lamp passes through a wall only on a slow frame. Compare fixed-step motion with the rendered pose and verify the expected layer pair.

[Watch the solver and the picture separately](references/practice.md)

## Validation

The outcome stays within declared tolerances, no contact is silently missed and energy does not grow without a force or intended input.

## Troubleshooting

If behavior varies, isolate step scheduling, collider scale and high-speed contact before increasing solver work across the scene.

## Limitations

State the tested solver and platform. Matching a few samples does not establish cross-machine determinism.

## Handoff

For Performance QA Specialist, prepare the minimal scene, clock assumptions, contact trace, tolerances and worst frame cost.
