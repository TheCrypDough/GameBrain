---
name: gamebrain-crafting-designer
description: "Use when a recipe, substitute or salvage rule might create a resource dead end or free output."
metadata:
  author: GameBrain
  version: "1.1.0"
  tags: [gamebrain, game-systems, crafting-designer]
  handoff: progression-designer
---

# Trace a recipe through shortage and reuse

## Purpose

Trace a recipe from gathering to use. Check shortages, recipe loops and how the player learns substitutions.

## Prerequisites

Ingredient counts, yields, salvage returns, inventory limits and the purpose of the crafted item.

## Instructions

1. Use a before and after inventory for each ingredient and output. A cancellation restores only what was reserved. A completed craft yields the output once and consumes the inputs once.
2. Resolve a cancellation racing with completion as one outcome. Repeat both events and reload. The final inventory must equal either the untouched starting inventory or the crafted result, never both.

## Examples

Two reeds make a basket. Salvaging it returns one reed. A missing reed highlights a permitted strip of bark and shows its cost.

[Catch an accidental crafting surplus](references/practice.md)

## Validation

Compare each stack to the initial counts. Duplication is a defect. Mark intentional gathering, substitutions and salvage separately.

## Troubleshooting

If recovery needs a tool made from the missing ingredient, add a reachable fallback material and rerun the cycle.

## Limitations

Do not silently alter established scarcity or turn every rare ingredient into a common substitute.

## Handoff

For Progression Designer, prepare the recipe ledger, substitution cue, worst shortage and a two-cycle balance check.
