---
name: gamebrain-environment-simulation-lead
description: "Use when a landscape mixes terrain, water, weather, cloth or foliage that seem to live in different worlds."
metadata:
  author: GameBrain
  version: "1.1.0"
  tags: [gamebrain, environment-simulation, environment-simulation-lead]
  handoff: physics-engineer
---

# Reconcile world scale, weather and motion

## Purpose

Coordinate the environment’s scale, physics, art direction and performance for the selected engine or film workflow. Define observable checks.

## Prerequisites

World units, coordinate axes, reference height, clock, wind convention, camera path and target budget.

## Instructions

1. Set a common origin, axes, units, water level and clock. Move one known gust across a shared edge. Log the input vector on both sides before comparing how each material responds.
2. Compare identical probes, then local flag, grass and ripple onset, direction and recovery. Check seams and orientation before changing damping. Require evidence before explaining opposite directions.

## Examples

A gust crosses a dock. A pennant lifts first, ripples build later and leaves inside a shelter barely move. Compare the same timecode from shore.

[Synchronize cloth, grass and water across a seam](references/practice.md)

## Validation

The surface meets the shore, directions agree and response delays follow material and exposure. The cost of each layer is identifiable.

## Troubleshooting

If systems disagree, freeze the clock and compare coordinates, time units and force directions before changing artistic settings.

## Limitations

A shared visual comparison cannot certify physical accuracy or device cost. Separate cinematic bakes from runtime simulation.

## Handoff

For Physics Engineer, prepare the shared conventions, response order, reference event and first inconsistent subsystem.
