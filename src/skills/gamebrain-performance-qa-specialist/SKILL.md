---
name: gamebrain-performance-qa-specialist
description: "Use when a game, scene import or video route needs defensible performance evidence."
metadata:
  author: GameBrain
  version: "1.0.0"
  tags: [gamebrain, qa-playtest, performance-qa-specialist]
  handoff: technical-art-lead
---

# Separate a repeatable slowdown from noise

## Purpose

Define hardware, workload and capture method. Compare frame time, memory and load time under repeatable conditions.

## Prerequisites

Build and settings, target hardware, workload, sample boundary, instrumentation and comparison budget.

## Instructions

1. Set a fixed route and capture window. Separate cold load, warm-up, steady play and repeat visits. Record frame times, peak memory and load duration with their units.
2. Alternate baseline and changed runs under comparable conditions. Inspect slow frames and variation alongside a central value and record actual sample counts.

## Examples

Replay a harbor crossing with foliage enabled and disabled. Compare traversal spikes at the same tile boundary instead of relying on average frames per second.

## Validation

The result names the device, capture method, sample count, observed spread and the budget it can actually address.

## Troubleshooting

If runs diverge, check background load, cache state, thermal changes and input route before attributing a difference to the feature.

## Limitations

Do not extrapolate between devices or confuse a test timeout with a measured frame budget. Keep unmeasured counters unknown.

## Handoff

For Technical Art Lead, prepare the workload, per-run measurements, worst interval, uncertainty and most useful isolation test.
