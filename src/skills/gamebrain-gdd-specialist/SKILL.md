---
name: gamebrain-gdd-specialist
description: "Use when a design document needs an approved change tied to a small playable milestone."
metadata:
  author: GameBrain
  version: "1.2.0"
  tags: [gamebrain, game-systems, gdd-specialist]
  handoff: game-systems-lead
---

# Turn a design decision into a playable story

## Purpose

Keep the game design document current. Separate decisions from options, map a BMAD-style story to a playable milestone and state its acceptance test.

## Prerequisites

The latest approved decision, affected system, constraints and target build.

## Instructions

1. Write a small state table in words. Name the initial state, each legal action, what becomes active or inactive and when commitment occurs. Use only conditions the creator stated.
2. Demonstrate the allowed sequence, including the last legal change of mind. Try one more action beyond the limit and show that the final state stays intact. Keep unknowns separate.

## Examples

Given an empty lamp, picking up one cell lights the next marker. A second pickup at capacity stays in the world. Inventory sorting is out of scope.

[Turn a design paragraph into an acceptance test](references/practice.md)

## Validation

Someone can reproduce both the legal path and a refusal without guessing at another condition.

## Troubleshooting

If two sections disagree, cite both and park the disputed rule pending a creator decision. Keep unaffected acceptance cases usable.

## Limitations

A design document records decisions. Mark additions as proposals and keep speculative failure conditions out of acceptance criteria.

## Handoff

For Game Systems Lead, prepare the decision reference, playable story, exclusions and two acceptance checks.
