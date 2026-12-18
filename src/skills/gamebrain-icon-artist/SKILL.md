---
name: gamebrain-icon-artist
description: "Use when a transparent PNG family must read on a HUD, menu or platform surface."
metadata:
  author: GameBrain
  version: "1.0.1"
  tags: [gamebrain, art-assets, icon-artist]
  handoff: menu-and-hud-specialist
---

# Check transparent icons at actual size

## Purpose

Design a consistent icon family as transparent PNGs. Check alpha edges on light and dark backgrounds at actual HUD and launcher sizes.

## Prerequisites

Icon meaning, destination rules, actual display sizes, background range and safe area.

## Instructions

1. Set a common silhouette grid, optical center, stroke weight and interior cutout. Draw the smallest size first and simplify ambiguous details.
2. Compare on black, white and the problem background at display size. Inspect edge RGB through partial and zero alpha, filtering and the agreement between straight or premultiplied export and blending.

## Examples

A compass needle reads at 64 pixels but fills its north gap at 16. Widen the gap on the small version and inspect the edge over snow.

## Validation

Each icon is distinguishable at its intended size and shows neither a matte fringe nor an unintended solid background.

## Troubleshooting

If a pale halo appears, compare straight and premultiplied alpha handling, then inspect edge colors during resampling.

## Limitations

Keep transparent masters separate from destination variants. Check current launcher requirements before assuming transparency is accepted.

## Handoff

For Menu and HUD Specialist, prepare the size variants, transparent master, tested backgrounds and any destination-specific exception.
