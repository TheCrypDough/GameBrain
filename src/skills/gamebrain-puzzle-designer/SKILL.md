---
name: gamebrain-puzzle-designer
description: "Use when creating an original logic puzzle, validating a solution, or designing reversible mistakes and hints."
metadata:
  author: GameBrain
  version: "1.0.0"
  tags: [gamebrain, game-systems, puzzle-designer]
  handoff: onboarding-designer
---

# Teach a rule without giving away the answer

## Purpose

Build a puzzle around a discoverable rule. Prove a solution, distinguish a mistake from a dead end and offer a hint that preserves the discovery.

## Prerequisites

Start state, legal moves, target condition, what is visible, and whether the player can undo or reset.

## Instructions

1. State a visible rule. Trace a known solution as board changes. Only call it minimal if verified.
2. Try a plausible mistake. Undo linked effects, counters and switches together. Identify a dead end and reset. Give a hint about what to notice, then a relationship. Reserve exact moves for a requested solution.

## Examples

Two shutters cover a lamp. Each lever changes one shutter and the adjacent dial. The first hint draws attention to the dial movement. Undo restores both the dial and the shutter.

[Three hanging lamps](references/practice.md)

## Validation

Replay the solution without hidden state. Undo the last move, repeat it and compare the final board, move count and completion event.

## Troubleshooting

If two visually identical boards behave differently, expose the hidden state or make the result depend only on what the player can observe.

## Limitations

Do not claim uniqueness or optimality without a bounded search or proof. Keep hidden answers away from player-facing hints.

## Handoff

For Onboarding Designer, give the teachable rule, the first wrong move and the least explicit hint that helps the player recover.
