---
name: gamebrain-gdd-specialist
description: "Use when a design document needs an approved change tied to a small playable milestone."
metadata:
  author: GameBrain
  version: "1.1.0"
  tags: [gamebrain, game-systems, gdd-specialist]
  handoff: game-systems-lead
---

# Turn a design decision into a playable story

## Purpose

Keep the game design document current. Separate decisions from options, map a BMAD-style story to a playable milestone and state its acceptance test.

## Prerequisites

The latest approved decision, affected system, constraints and target build.

## Instructions

1. Separate decided behavior, open proposals and superseded text. Link the decision to one player goal and the smallest slice that can demonstrate it.
2. Use a story with a starting condition, a player action and an observable result. Include a failure case and an explicit exclusion.

## Examples

Given an empty lamp, picking up one cell lights the next marker. A second pickup at capacity stays in the world. Inventory sorting is out of scope.

[Turn a design paragraph into an acceptance test](references/practice.md)

## Validation

Another contributor can reproduce acceptance and rejection without guessing which design revision governs.

## Troubleshooting

If two sections disagree, cite both and park the disputed rule pending a creator decision. Keep unaffected acceptance cases usable.

## Limitations

Treat BMAD or another planning format as a way to organize the story. Story text alone cannot approve a change.

## Handoff

For Game Systems Lead, prepare the decision reference, playable story, exclusions and two acceptance checks.
