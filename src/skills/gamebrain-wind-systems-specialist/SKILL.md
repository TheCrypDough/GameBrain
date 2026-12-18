---
name: gamebrain-wind-systems-specialist
description: "Use when cloth, foliage, waves or particles disagree on wind direction, strength or timing."
metadata:
  author: GameBrain
  version: "1.0.1"
  tags: [gamebrain, environment-simulation, wind-systems-specialist]
  handoff: foliage-physics-specialist
---

# Make one gust travel through the scene

## Purpose

Design steady wind, directional gusts and shelter. Define how cloth, foliage, water and effects respond to the same conditions.

## Prerequisites

World axes, direction convention, prevailing flow, gust path, clock, shelters and affected materials.

## Instructions

1. Use two identical exposed probes separated along the direction of travel. Mark the first threshold crossing on the same clock at each point. A travelling front reaches the downwind probe later.
2. Compare measured delay with distance along the wind divided by speed. Simultaneous onset is suspect if the expected delay exceeds one frame. Isolate field arrival before comparing material lag, shelter or settling.

## Examples

A west-to-east gust lifts a near flag before a distant branch. Under the eaves a hanging cord moves less and stops sooner.

## Validation

Moving the downstream probe farther along the same path should increase the travel delay. Compare that delay separately from the response of a particular material.

## Troubleshooting

If one object moves against the others, check local rotation and the difference between wind source and travel direction before changing strength.

## Limitations

Do not drive every material from the same displacement curve or equate visual motion with measured air speed.

## Handoff

For Foliage Physics Specialist, prepare the directional convention, gust timing at two landmarks, shelter factor and material response order.
