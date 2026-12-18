---
name: gamebrain-gamemaker-specialist
description: "Use when a GameMaker object duplicates, vanishes or collides inconsistently during a room change."
metadata:
  author: GameBrain
  version: "1.0.0"
  tags: [gamebrain, engineering, gamemaker-specialist]
  handoff: gameplay-systems-engineer
---

# Trace GameMaker object state between rooms

## Purpose

Trace object events and GML state across rooms. Verify persistence and collision behavior on the chosen runner.

## Prerequisites

GameMaker runtime version, target runner, affected objects, room order, event code and persistence flags.

## Instructions

1. Map creation, room entry, step and collision events for the relevant instances. Mark which values belong to an instance and which persist globally.
2. Leave and re-enter a room from a clean start and after a saved transition. Compare instance identity, collision masks and creation order on the selected runner.

## Examples

A persistent ferry follows the player into a room that places another ferry. Count both instance sources before changing the interaction event.

## Validation

Each room has the expected live instances and exactly one collision response per intended contact on the tested runner.

## Troubleshooting

If only one runner differs, compare variable initialization and event dependencies before adding a target-specific condition.

## Limitations

Confirm the applicable GML runtime and export settings. Keep existing save data and room placements intact during diagnosis.

## Handoff

For Gameplay Systems Engineer, prepare the event sequence, persistence owner, duplicate source and affected runner.
