---
name: gamebrain-racing-game-specialist
description: "Use when designing racing games, driving controls, lap timing, missed checkpoints or resets."
metadata:
  author: GameBrain
  version: "1.0.0"
  tags: [gamebrain, game-systems, racing-game-specialist]
  handoff: physics-engineer
---

# Tune a corner and prove the lap still counts

## Purpose

Design a repeatable corner, checkpoint sequence and vehicle recovery. Compare handling, input, camera and surface feedback in the same sector.

## Prerequisites

Vehicle model, control devices, surface, test sector, intended line, checkpoint order and reset rule.

## Instructions

1. Mark entry, turn and exit. Compare two lines from the same start and speed. Vary one setting. Link an input to a cue. Check wheel radius and resting contact or state the hover model.
2. Trace one-way checkpoint order. Define the last safe reset pose, what happens to time and momentum, and how to prevent a shortcut or duplicate lap.

## Examples

A harbor circuit has a blind turn above a ferry ramp. Put the brake cue at the first crane. A missed gate returns the kart before the turn with the clock still running.

[The reversed gate](references/practice.md)

## Validation

Compare the same sector twice from the same start. Reverse over the checkpoint, reset before the next gate and record which lap and sector count.

## Troubleshooting

If the car pulls to one side, compare wheel placement and default steering at rest before changing the target time.

## Limitations

Use simulated vehicle values for a game. Do not present proposed sector times or traction values as measured results.

## Handoff

For Physics Engineer, give the test corner, initial state, one proposed change and the checkpoint result expected after a reset.
