---
name: gamebrain-crafting-designer
description: "Use when a recipe, substitute or salvage rule might create a resource dead end or free output."
metadata:
  author: GameBrain
  version: "1.0.0"
  tags: [gamebrain, game-systems, crafting-designer]
  handoff: progression-designer
---

# Trace a recipe through shortage and reuse

## Purpose

Trace a recipe from gathering to use. Check shortages, recipe loops and how the player learns substitutions.

## Prerequisites

Ingredient counts, yields, salvage returns, inventory limits and the purpose of the crafted item.

## Instructions

1. Trace gathering, substitution, crafting, use and salvage as an item ledger. Mark which inputs are renewable or returned.
2. Repeat the cheapest cycle twice. Test a missing ingredient, full inventory and cancellation before commitment. Show the player a valid substitute.

## Examples

Two reeds make a basket. Salvaging it returns one reed. A missing reed highlights a permitted strip of bark and shows its cost.

## Validation

No unintended cycle creates resources. A refused or cancelled recipe leaves ingredients and output consistent.

## Troubleshooting

If recovery needs a tool made from the missing ingredient, add a reachable fallback material and rerun the cycle.

## Limitations

Do not silently alter established scarcity or turn every rare ingredient into a common substitute.

## Handoff

For Progression Designer, prepare the recipe ledger, substitution cue, worst shortage and a two-cycle balance check.
