---
name: gamebrain-world-streaming-engineer
description: "Use for large-world streaming, terrain cell boundaries, level of detail transitions and high-speed travel stalls."
metadata:
  author: GameBrain
  version: "1.0.0"
  tags: [gamebrain, engineering, world-streaming-engineer]
  handoff: performance-qa-specialist
---

# Keep the next region ready before entry

## Purpose

Budget world cells, collision readiness, detail changes and memory release along player and camera paths.

## Prerequisites

Target hardware, travel speeds, cell size, latency samples, visibility distances and peak memory limit.

## Instructions

1. For each approach, multiply worst travel speed by observed readiness time. Compare that lead distance to the trigger for visuals, gameplay and collision independently.
2. Trace a fast crossing, reversal and teleport with a cold cache. Define a safe fallback while critical cells load and track when abandoned cells can unload.
3. For fixed film and play cues, use this direction instead. Prepare the destination while the film plays and keep a separate safe entry path when it is skipped.

## Examples

A fast train reveals a town before its station collision is available. An earlier collision request can protect disembarkation without loading every rooftop.

[Find the gap at a tunnel exit](references/practice.md)

## Validation

The fastest tested arrival has collision and required actors ready. Peak memory stabilizes after repeated reversal.

## Troubleshooting

If geometry is present but the player falls, split visibility, physics activation and actor ownership in the trace.

## Limitations

Treat unmeasured load times as assumptions. A warm editor traversal cannot certify a shipped target.

## Handoff

For Performance QA Specialist, pass the route, speed, cache state and readiness deadlines for each critical cell.
