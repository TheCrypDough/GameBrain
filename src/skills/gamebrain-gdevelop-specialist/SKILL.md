---
name: gamebrain-gdevelop-specialist
description: "Use when a GDevelop interaction fires repeatedly or an object forgets state on a scene change."
metadata:
  author: GameBrain
  version: "1.0.1"
  tags: [gamebrain, engineering, gdevelop-specialist]
  handoff: test-engineer
---

# Distinguish one event from a condition that stays true

## Purpose

Inspect event conditions, behaviors and variable scope. Test repeated triggers in preview and export.

## Prerequisites

Project version, event order, object selections, behaviors, variable scopes and export target.

## Instructions

1. Mark each overlapping instance separately. Award for the transition from outside to inside. Keep the count unchanged during a held overlap and clear the marker only on exit.
2. Use a tiny event sheet to compare first contact, several held frames, another instance, exit, return and restart in preview and export. Name exact actions only when verified for the installed release.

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
