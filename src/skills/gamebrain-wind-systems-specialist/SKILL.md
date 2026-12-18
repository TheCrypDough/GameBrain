---
name: gamebrain-wind-systems-specialist
description: "Use when cloth, foliage, waves or particles disagree on wind direction, strength or timing."
metadata:
  author: GameBrain
  version: "1.1.0"
  tags: [gamebrain, environment-simulation, wind-systems-specialist]
  handoff: foliage-physics-specialist
---

# Make one gust travel through the scene

## Purpose

Design steady wind, directional gusts and shelter. Define how cloth, foliage, water and effects respond to the same conditions.

## Prerequisites

World axes, direction convention, prevailing flow, gust path, clock, shelters and affected materials.

## Instructions

1. Place identical exposed probes along the direction of travel. Use separation along the wind divided by front speed for expected seconds. Multiply by the frame rate for expected frames.
2. Record observed delay separately as downwind onset frame minus upwind onset frame using one threshold and clock. If both move together despite a resolvable expected gap, inspect field propagation before cloth response.

## Examples

A west-to-east gust lifts a near flag before a distant branch. Under the eaves a hanging cord moves less and stops sooner.

[Measure travel time independently of fabric lag](references/practice.md)

## Validation

Moving the downstream probe farther along the same path should increase the travel delay. Compare that delay separately from the response of a particular material.

## Troubleshooting

If one object moves against the others, check local rotation and the difference between wind source and travel direction before changing strength.

## Limitations

Do not drive every material from the same displacement curve or equate visual motion with measured air speed.

## Handoff

For Foliage Physics Specialist, prepare the directional convention, gust timing at two landmarks, shelter factor and material response order.
