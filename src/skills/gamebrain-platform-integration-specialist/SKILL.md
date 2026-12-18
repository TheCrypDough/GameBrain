---
name: gamebrain-platform-integration-specialist
description: "Use when a game or playable movie needs the same core behavior on different platforms."
metadata:
  author: GameBrain
  version: "1.1.0"
  tags: [gamebrain, release-distribution, platform-integration-specialist]
  handoff: engineering-lead
---

# Trace one feature across target adapters

## Purpose

Map each target to its runtime, input, storage and service adapters. Mark missing capabilities and define a smoke test.

## Prerequisites

Common feature, project runtime, target devices, input, storage and service requirements and fallback policy.

## Instructions

1. Map each target’s runtime, input, storage, identity and service adapters to a concrete feature. Mark native behavior, tested substitute, planned integration and missing support separately.
2. Use a persistent operation ID tied to the active account. Check offline play, retry, duplicate confirmation and account change. Reconcile one authoritative result before clearing a pending entry. Verify fallback without the service.

## Examples

The same turn gesture maps to touch drag and controller look. Both store the resulting story choice while an offline platform defers synchronization.

[Reconcile an offline achievement](references/practice.md)

## Validation

Each required capability has a traceable adapter and target-specific proof or a named gap. The fallback preserves the underlying decision.

## Troubleshooting

If two targets disagree, compare the common event and saved record before changing device-specific presentation.

## Limitations

A platform name in a menu is only a target. Do not infer native support or external service access from it.

## Handoff

For Engineering Lead, prepare the feature-to-adapter map, smoke route, fallback result and highest-impact missing capability.
