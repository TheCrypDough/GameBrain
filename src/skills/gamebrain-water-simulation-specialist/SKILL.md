---
name: gamebrain-water-simulation-specialist
description: "Use when boats, shorelines or swimmers disagree with the apparent height, flow or rhythm of water."
metadata:
  author: GameBrain
  version: "1.1.0"
  tags: [gamebrain, environment-simulation, water-simulation-specialist]
  handoff: physics-engineer
---

# Match a visible wave to physical contact

## Purpose

Design wave, current and buoyancy behavior for oceans, rivers or other water bodies. Specify interaction, visual detail, collision and performance checks for the target.

## Prerequisites

Water type, units, depth, wave and current direction, object dimensions, clock and interaction budget.

## Instructions

1. Use the same position and clock for the floating object and the broad surface. Mark their actual peak times, not when the object starts rising. Equal peaks weaken a timing explanation.
2. Keep buoy settings fixed. Compare the same replay with foam on and off. Measure the residual tail before changing secondary effects. Never invent settling limits or infer a damping fault from foam alone.

## Examples

A buoy rises while a crest passes. Compare the waterline against a marked band on the buoy, then remove decorative ripples and replay.

[Separate a moving buoy from lingering foam](references/practice.md)

## Validation

A rise is different from a peak. Compare peak to peak and onset to onset. State what observation would rule out a mismatch.

## Troubleshooting

If the samples still diverge, align timestamps and spaces before testing a single change to damping or sampling.

## Limitations

Report measured differences. Never invent an acceptable lag or infer the cause from a single pair. A game approximation cannot validate a fluid model.

## Handoff

For Physics Engineer, prepare the sampled surface, timing convention, crest test, waterline discrepancy and recovery behavior.
