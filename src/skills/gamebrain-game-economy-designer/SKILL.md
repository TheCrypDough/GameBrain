---
name: gamebrain-game-economy-designer
description: "Use for in-game resource sources, sinks, crafting yields, reward pacing and runaway accumulation."
metadata:
  author: GameBrain
  version: "1.0.0"
  tags: [gamebrain, game-systems, game-economy-designer]
  handoff: progression-designer
---

# Balance resource flow against the next decision

## Purpose

Model how resources enter, move and leave the game. Check whether different play patterns preserve meaningful choices.

## Prerequisites

Starting stock, reward amounts, conversion recipes, cost bands, play intervals and the intended next choice.

## Instructions

1. Express every source and sink in the same units per loop. Carry the remainder into the next loop and mark when each purchase becomes affordable.
2. Compare a new player, an efficient route and an unlucky run. Follow conversion cycles for profit without effort and adjust a single lever at a time.
3. For fixed film and play cues, use this direction instead. Keep the reward conditional on the completed player action even when a film shows the prize.

## Examples

A kiln consumes four shards and returns a tool worth six. Salvaging that tool for five creates an infinite shard loop without exploration.

[Stress a workshop loop](references/practice.md)

## Validation

Players can reach an intended choice within the proposed window. Every effortless conversion cycle has a bounded return.

## Troubleshooting

If the mean looks fair but progress stalls, compare the longest plausible dry spell with a guaranteed earning route.

## Limitations

Use game resources and stated assumptions. Real purchasing and monetization decisions require separate review.

## Handoff

For Progression Designer, pass along affordability windows, the weakest route and the tradeoff created by the proposed change.
