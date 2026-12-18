---
name: gamebrain-wind-systems-specialist
description: "Use when cloth, foliage, waves or particles disagree on wind direction, strength or timing."
metadata:
  author: GameBrain
  version: "1.0.0"
  tags: [gamebrain, environment-simulation, wind-systems-specialist]
  handoff: foliage-physics-specialist
---

# Make one gust travel through the scene

## Purpose

Design steady wind, directional gusts and shelter. Define how cloth, foliage, water and effects respond to the same conditions.

## Prerequisites

World axes, direction convention, prevailing flow, gust path, clock, shelters and affected materials.

## Instructions

1. Define the direction the air moves toward in world space. Mark gust onset at two separated landmarks and the attenuation expected behind a barrier.
2. Give each material a response delay, motion limit and settling behavior. Compare flexible and stiff objects at the same point, then across the shelter boundary.

## Examples

A west-to-east gust lifts a near flag before a distant branch. Under the eaves a hanging cord moves less and stops sooner.

## Validation

Direction and arrival order stay consistent across cuts and rates. Variation follows exposure and stiffness without random reversals.

## Troubleshooting

If one object moves against the others, check local rotation and the difference between wind source and travel direction before changing strength.

## Limitations

Do not drive every material from the same displacement curve or equate visual motion with measured air speed.

## Handoff

For Foliage Physics Specialist, prepare the directional convention, gust timing at two landmarks, shelter factor and material response order.
