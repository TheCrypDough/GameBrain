---
name: gamebrain-foliage-physics-specialist
description: "Use when plants slide, move in lockstep or pop when a player brushes past a level-of-detail boundary."
metadata:
  author: GameBrain
  version: "1.1.0"
  tags: [gamebrain, environment-simulation, foliage-physics-specialist]
  handoff: performance-qa-specialist
---

# Blend wind and local contact across distance

## Purpose

Design foliage motion and contact reactions across wind, player interaction and distance. Check local variation, transitions and performance.

## Prerequisites

Plant scale and stiffness, root anchors, wind field, contact radius, view distances and available frame budget.

## Instructions

1. Keep roots fixed. Separate trunk bend, branch sway and fine leaf flutter. Vary phase by stable plant identity while sharing the larger gust.
2. Layer a directional contact and damp its recovery. Walk through the same patch at each detail level and compare the silhouette during transition.

## Examples

Reeds bend around a boot, spring back once and rejoin the moving wind pattern. Far reeds retain the broad sway without per-leaf movement.

[Keep a trunk rooted while a crown moves](references/practice.md)

## Validation

The root never drifts, contact falls off smoothly and a distance change does not reset the gust phase or flatten the whole patch.

## Troubleshooting

If the patch pops, compare near and far displacement at the handover distance and blend the shared motion before adding detail.

## Limitations

Keep collision coverage explicit. Animated foliage cannot establish that the gameplay path is blocked.

## Handoff

For Performance QA Specialist, prepare the plant motion layers, contact test, distance transition and worst visible patch.
