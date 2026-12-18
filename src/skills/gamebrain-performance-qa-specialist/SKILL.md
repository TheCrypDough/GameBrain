---
name: gamebrain-performance-qa-specialist
description: "Use when a game, scene import or video route needs defensible performance evidence."
metadata:
  author: GameBrain
  version: "1.1.0"
  tags: [gamebrain, qa-playtest, performance-qa-specialist]
  handoff: technical-art-lead
---

# Separate a repeatable slowdown from noise

## Purpose

Define hardware, workload and capture method. Compare frame time, memory and load time under repeatable conditions.

## Prerequisites

Build and settings, target hardware, workload, sample boundary, instrumentation and comparison budget.

## Instructions

1. Keep device, build and route fixed. Capture the individual frame durations around first use, an immediate repeat and another cold launch. Mark the event on each trace.
2. Compare the worst frame and neighboring work against a warm control. Look for coincident load, allocation, compilation or simulation cost where observable. Request any missing measurements before naming hardware, a cause or a target.

## Examples

Replay a harbor crossing with foliage enabled and disabled. Compare traversal spikes at the same tile boundary instead of relying on average frames per second.

[Capture a first-flash hitch](references/practice.md)

## Validation

The result names the device, capture method, sample count, observed spread and the budget it can actually address.

## Troubleshooting

If runs diverge, check background load, cache state, thermal changes and input route before attributing a difference to the feature.

## Limitations

Do not extrapolate between devices or confuse a test timeout with a measured frame budget. Keep unmeasured counters unknown.

## Handoff

For Technical Art Lead, prepare the workload, per-run measurements, worst interval, uncertainty and most useful isolation test.
