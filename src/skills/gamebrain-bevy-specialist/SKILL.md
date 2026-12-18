---
name: gamebrain-bevy-specialist
description: "Use when a Bevy entity appears late, survives a state transition or behaves inconsistently across updates."
metadata:
  author: GameBrain
  version: "1.0.0"
  tags: [gamebrain, engineering, bevy-specialist]
  handoff: gameplay-systems-engineer
---

# Order Bevy systems around state changes

## Purpose

Trace Rust components, systems, schedule ordering and assets. Test state changes with the locked crate versions.

## Prerequisites

Locked Bevy and Rust versions, app states, affected components, systems, schedules and asset readiness.

## Instructions

1. Map the producer and consumer of each component or resource. Mark deferred changes, required ordering and the point where the intended entity becomes visible.
2. Trace entry, first update, exit and re-entry with a delayed asset. Compare counts and change detection using the scheduling rules for the pinned crate.

## Examples

A loading screen disappears before the ferry exists. Separate the asset-ready signal from the spawn and check when the camera query can see it.

## Validation

The same transition creates the expected entity count once, leaves no obsolete state and starts with the intended assets available.

## Troubleshooting

If a result varies, inspect scheduling dependencies and deferred application before forcing every system into one serial chain.

## Limitations

Use the matching crate documentation. Keep migration advice separate from fixes in the current schedule.

## Handoff

For Gameplay Systems Engineer, prepare the system ordering, deferred boundary, state-transition trace and minimal reproduction.
