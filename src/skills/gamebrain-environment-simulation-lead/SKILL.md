---
name: gamebrain-environment-simulation-lead
description: "Use when a landscape mixes terrain, water, weather, cloth or foliage that seem to live in different worlds."
metadata:
  author: GameBrain
  version: "1.2.1"
  tags: [gamebrain, environment-simulation, environment-simulation-lead]
  handoff: physics-engineer
---

# Reconcile world scale, weather and motion

## Purpose

Coordinate the environment’s scale, physics, art direction and performance for the selected engine or film workflow. Define observable checks.

## Prerequisites

World units, coordinate axes, reference height, clock, wind convention, camera path and target budget.

## Instructions

1. Use one shared driver. For wind, send one gust through every named layer. Log its vector at paired points on both sides of the seam. Agree on world axes, speed units and a common clock.
2. Compare each layer’s direction, onset and decay. If the driver flips or resets, fix the field first. Different materials can settle at different times.

## Examples

A gust crosses a dock. A pennant lifts first, ripples build later and leaves inside a shelter barely move. Compare the same timecode from shore.

[Synchronize cloth, grass and water across a seam](references/practice.md)

## Validation

The field crosses the seam in one coordinate system. Match samples at coincident positions and explain any remaining material differences with recorded traces.

### First checks

Check that the same gust drives wind effects across a boundary.

- **The seam** Move one probe across the join while the disturbance passes. Plot direction and strength in world space. A sudden reversal suggests a basis or sign mismatch.
- **The timing** Start calm and send a single gust through all layers. Mark the arrival of the wind and the first response separately. A slow response can outlast the gust.

## Troubleshooting

If systems disagree, freeze the clock and compare coordinates, time units and force directions before changing artistic settings.

## Limitations

A shared visual comparison cannot certify physical accuracy or device cost. Separate cinematic bakes from runtime simulation.

## Handoff

For Physics Engineer, prepare the shared conventions, response order, reference event and first inconsistent subsystem.
