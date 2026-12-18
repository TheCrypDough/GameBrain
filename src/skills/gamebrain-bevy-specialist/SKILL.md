---
name: gamebrain-bevy-specialist
description: "Use when a Bevy entity appears late, survives a state transition or behaves inconsistently across updates."
metadata:
  author: GameBrain
  version: "1.1.0"
  tags: [gamebrain, engineering, bevy-specialist]
  handoff: gameplay-systems-engineer
---

# Order Bevy systems around state changes

## Purpose

Trace Rust components, systems, schedule ordering and assets. Test state changes with the locked crate versions.

## Prerequisites

Locked Bevy and Rust versions, app states, affected components, systems, schedules and asset readiness.

## Instructions

1. Mark the update tick and entity for the producer and consumer. Trace scheduling sets, run conditions, deferred insertion, visibility to queries and transform propagation on the same timeline.
2. Check the actual schedules for the pinned crate. Compare first load and re-entry. Find the first value one system sees late. Confirm the cause on a minimal copy before adding ordering constraints.

## Examples

A loading screen disappears before the ferry exists. Separate the asset-ready signal from the spawn and check when the camera query can see it.

[Separate a delayed command from a late camera](references/practice.md)

## Validation

The same transition creates the expected entity count once, leaves no obsolete state and starts with the intended assets available.

## Troubleshooting

If a result varies, inspect scheduling dependencies and deferred application before forcing every system into one serial chain.

## Limitations

Use the matching crate documentation. Keep migration advice separate from fixes in the current schedule.

## Handoff

For Gameplay Systems Engineer, prepare the system ordering, deferred boundary, state-transition trace and minimal reproduction.
