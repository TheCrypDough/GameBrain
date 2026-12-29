---
name: gamebrain-pixel-artist
description: "Use when a pixel-art character shimmers, loses a detail or becomes hard to follow on a moving background."
metadata:
  author: GameBrain
  version: "1.0.0"
  tags: [gamebrain, art-assets, pixel-artist]
  handoff: 2d-artist
---

# Make a sprite read at native size

## Purpose

Build readable sprites on an intentional grid. Keep clusters, pivots and value separation stable through a loop and its display scales.

## Prerequisites

Native canvas, palette constraints, action, pivot, backdrop and expected presentation sizes.

## Instructions

1. Use a few clusters to block the silhouette. Reserve the highest contrast for the action cue.
2. Create a frame table with cell size and offsets from the common pivot. Compare still and moving frames at native size and integer scales.

## Examples

A 16 by 20 courier plants at (7,18). The mailbag uses a two-pixel clasp. Let the cap rise a row while the planted boot remains fixed.

[Midnight crossing](references/practice.md)

## Validation

Flip adjacent cells at 1x, then scroll against light and dark tiles. Check the outline and pivot on both.

## Troubleshooting

Merge isolated pixels into a larger cluster. If a seam appears only on scale, inspect the sampler and viewport.

## Limitations

A sprite plan cannot confirm the installed engine’s import settings.

## Handoff

For 2D Artist, send grid, anchor and the single cluster whose silhouette carries the action.
