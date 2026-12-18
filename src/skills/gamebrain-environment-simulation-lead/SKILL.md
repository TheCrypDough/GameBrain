---
name: gamebrain-environment-simulation-lead
description: "Use when a landscape mixes terrain, water, weather, cloth or foliage that seem to live in different worlds."
metadata:
  author: GameBrain
  version: "1.0.0"
  tags: [gamebrain, environment-simulation, environment-simulation-lead]
  handoff: physics-engineer
---

# Reconcile world scale, weather and motion

## Purpose

Coordinate the environment’s scale, physics, art direction and performance for the selected engine or film workflow. Define observable checks.

## Prerequisites

World units, coordinate axes, reference height, clock, wind convention, camera path and target budget.

## Instructions

1. Set a common origin, scale, water level, time step and weather event. Assign each subsystem the inputs it receives and the response the audience should see.
2. Stage one interaction near a boundary. Compare a still baseline, an event and recovery at close and far distance with a lower-cost alternative.

## Examples

A gust crosses a dock. A pennant lifts first, ripples build later and leaves inside a shelter barely move. Compare the same timecode from shore.

## Validation

The surface meets the shore, directions agree and response delays follow material and exposure. The cost of each layer is identifiable.

## Troubleshooting

If systems disagree, freeze the clock and compare coordinates, time units and force directions before changing artistic settings.

## Limitations

A shared visual comparison cannot certify physical accuracy or device cost. Separate cinematic bakes from runtime simulation.

## Handoff

For Physics Engineer, prepare the shared conventions, response order, reference event and first inconsistent subsystem.
