---
name: gamebrain-turn-based-tactics-specialist
description: "Use when building a turn-based tactics encounter, previewing a legal move, or making an enemy response readable."
metadata:
  author: GameBrain
  version: "1.0.0"
  tags: [gamebrain, game-systems, turn-based-tactics-specialist]
  handoff: encounter-designer
---

# Give one turn two defensible moves

## Purpose

Design a turn with limited movement, a visible opponent plan and a meaningful choice between positions. Check costs, occupancy and end-of-turn consequences.

## Prerequisites

Grid size, blocked tiles, adjacency, movement allowance, opposition, turn order and a win condition.

## Instructions

1. Mark two legal routes from the same origin. Count each entered tile once. Specify diagonal moves, occupied spaces and the end of the turn.
2. Show enemy intent before commitment. Compare a safe delay to a risky rescue. Trace opponent response and victory checks in order. Reject illegal moves without spending points.

## Examples

A courier has three moves. The east path crosses a warned square in two. The north path spends three and ends behind a crate. Highlight the danger before confirming the short path.

[The last square on the ramp](references/practice.md)

## Validation

Trace from the same origin with exactly enough points and one point less. Compare the preview cost with the actual destination and remaining points.

## Troubleshooting

If the preview passes through a corner, align the pathfinder and the confirmation rule on whether diagonal corner cutting is legal.

## Limitations

Declare assumed costs and timings. A paper trace alone cannot certify a playable build or a balanced campaign.

## Handoff

For Encounter Designer, compare the two final positions, enemy response and turn cost, including one rejected action.
