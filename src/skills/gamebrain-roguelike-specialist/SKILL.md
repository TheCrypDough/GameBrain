---
name: gamebrain-roguelike-specialist
description: "Use when designing a roguelike or roguelite, testing generated rooms or deciding what survives a restart."
metadata:
  author: GameBrain
  version: "1.0.0"
  tags: [gamebrain, game-systems, roguelike-specialist]
  handoff: progression-designer
---

# Make a surprising run reproducible

## Purpose

Shape a replayable run from a seed, route and rewards. Guarantee a viable opening and keep run state separate from permanent unlocks.

## Prerequisites

Generator version, seed policy, first room, constraints, loot rules, save boundary and allowed persistent unlocks.

## Instructions

1. Guarantee a path through all prerequisites before adding optional risk. Use a bounded fallback for impossible layouts.
2. Separate map, loot and cosmetic randomness. Record seed, version, current state and actions. Give one reward that changes a decision. Show what resets, what persists and how to resume without a second claim.

## Examples

Three chambers show a locked hatch before the key. Put the key on the guaranteed route. One optional detour can trade a shield for a second exit. Confetti must not change the next room.

[The four doors](references/practice.md)

## Validation

Replay the same input on the same version and seed. Compare exits and rewards after a cosmetic change, then test another seed and a load from the middle.

## Troubleshooting

If an exit needs its own reward, move the prerequisite before the obstruction or select a known valid layout after a fixed attempt limit.

## Limitations

Seeds alone do not establish identical output across versions or engines. Distinguish a proposed layout check from an executed sweep.

## Handoff

For Progression Designer, describe the route guarantee, one run-only reward, the persistent change and the next choice those changes affect.
