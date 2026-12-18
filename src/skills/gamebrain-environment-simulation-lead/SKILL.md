---
name: gamebrain-environment-simulation-lead
description: "Use when a landscape mixes terrain, water, weather, cloth or foliage that seem to live in different worlds."
metadata:
  author: GameBrain
  version: "1.2.0"
  tags: [gamebrain, environment-simulation, environment-simulation-lead]
  handoff: physics-engineer
---

# Reconcile world scale, weather and motion

## Purpose

Coordinate the environment’s scale, physics, art direction and performance for the selected engine or film workflow. Define observable checks.

## Prerequisites

World units, coordinate axes, reference height, clock, wind convention, camera path and target budget.

## Instructions

1. Use the same world axes, units and simulation clock for every layer. Send one known disturbance across the seam. Log the driving vector at paired positions and times on both sides. Check field continuity before comparing materials.
2. Compare local direction, onset and settling against the same input. Different response delays can be valid. A flip, jump or reset at the boundary needs investigation before tuning damping.

## Examples

A gust crosses a dock. A pennant lifts first, ripples build later and leaves inside a shelter barely move. Compare the same timecode from shore.

[Synchronize cloth, grass and water across a seam](references/practice.md)

## Validation

The field crosses the seam in one coordinate system. Match samples at coincident positions and explain any remaining material differences with recorded traces.

### First checks

Check that foliage, cloth and surface motion share a coherent driving field across a boundary.

- **The seam** Move one probe across the join while the disturbance passes. Plot direction and strength in world space. A sudden reversal suggests a basis or sign mismatch.
- **The timing** Start from a calm field, apply one pulse and stop it. Record when each layer sees the pulse. The driver should agree even when the materials settle at different speeds.

## Troubleshooting

If systems disagree, freeze the clock and compare coordinates, time units and force directions before changing artistic settings.

## Limitations

A shared visual comparison cannot certify physical accuracy or device cost. Separate cinematic bakes from runtime simulation.

## Handoff

For Physics Engineer, prepare the shared conventions, response order, reference event and first inconsistent subsystem.
