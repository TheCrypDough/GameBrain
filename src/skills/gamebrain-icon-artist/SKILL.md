---
name: gamebrain-icon-artist
description: "Use when a transparent PNG family must read on a HUD, menu or platform surface."
metadata:
  author: GameBrain
  version: "1.1.0"
  tags: [gamebrain, art-assets, icon-artist]
  handoff: menu-and-hud-specialist
---

# Check transparent icons at actual size

## Purpose

Design a consistent icon family as transparent PNGs. Check alpha edges on light and dark backgrounds at actual HUD and launcher sizes.

## Prerequisites

Icon meaning, destination rules, actual display sizes, background range and safe area.

## Instructions

1. Use the stated icon size and compare the PNG edge on black, white and the reported background. Look at RGB separately from alpha. Zero alpha is invisible at that texel. Partial coverage contributes color.
2. Compare the source grid with the filtered result. Check unexpected matte RGB, neighboring transparent pixels, padding and straight versus premultiplied blending. Change one factor per test and keep cutouts visible.

## Examples

A compass needle reads at 64 pixels but fills its north gap at 16. Widen the gap on the small version and inspect the edge over snow.

[Trace a pale fringe on a transparent PNG](references/practice.md)

## Validation

Each icon is distinguishable at its intended size and shows neither a matte fringe nor an unintended solid background.

## Troubleshooting

If a pale halo appears, compare straight and premultiplied alpha handling, then inspect edge colors during resampling.

## Limitations

Keep transparent masters separate from destination variants. Check current launcher requirements before assuming transparency is accepted.

## Handoff

For Menu and HUD Specialist, prepare the size variants, transparent master, tested backgrounds and any destination-specific exception.
