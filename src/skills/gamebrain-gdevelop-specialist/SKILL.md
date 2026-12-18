---
name: gamebrain-gdevelop-specialist
description: "Use when a GDevelop interaction fires repeatedly or an object forgets state on a scene change."
metadata:
  author: GameBrain
  version: "1.0.0"
  tags: [gamebrain, engineering, gdevelop-specialist]
  handoff: test-engineer
---

# Distinguish one event from a condition that stays true

## Purpose

Inspect event conditions, behaviors and variable scope. Test repeated triggers in preview and export.

## Prerequisites

Project version, event order, object selections, behaviors, variable scopes and export target.

## Instructions

1. Record which conditions remain true on successive frames and which represent a new event. Mark object, scene and global variables at each action.
2. Compare a held overlap, a second instance, an exit and return, and a fresh start. Repeat in preview and export with the same input.

## Examples

Standing on a dock adds fare every frame. Track first contact and the event that should allow another fare after leaving.

## Validation

The intended object changes once per valid entry. Re-entry and scene reload preserve only the values the design requires.

## Troubleshooting

If a single trigger also blocks another instance, inspect selection and per-object state before adding a global flag.

## Limitations

Check the exact extension or behavior version. Keep payment or inventory effects in a local test scenario.

## Handoff

For Test Engineer, prepare the variable ownership, repeated condition, rearm event and preview-to-export comparison.
