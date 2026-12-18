---
name: gamebrain-gdevelop-specialist
description: "Use when a GDevelop event should fire once per contact, reset on exit or track two overlapping instances independently."
metadata:
  author: GameBrain
  version: "1.1.0"
  tags: [gamebrain, engineering, gdevelop-specialist]
  handoff: test-engineer
---

# Distinguish one event from a condition that stays true

## Purpose

Inspect event conditions, behaviors and variable scope. Test repeated triggers in preview and export.

## Prerequisites

Project version, event order, object selections, behaviors, variable scopes and export target.

## Instructions

1. Use a separate inside marker per interacting pair. Award on the outside-to-inside transition only. A held overlap keeps the marker and score. Reset only that pair on exit, even if another overlap continues.
2. In a tiny event sheet test first entry, held frames, a second instance, leaving only one, re-entry and scene restart. Compare preview and export. Keep unverified condition names out of the plan.

## Examples

Walk into a pad and stay. One chime should play. Enter a second pad while keeping one foot on the first. Only the second chime should sound. Leave and re-enter that pad to earn another.

[Distinguish entering a trigger from remaining inside](references/practice.md)

## Validation

The intended object changes once per valid entry. Re-entry and scene reload preserve only the values the design requires.

## Troubleshooting

If a single trigger also blocks another instance, inspect selection and per-object state before adding a global flag.

## Limitations

Check the exact extension or behavior version. Keep payment or inventory effects in a local test scenario.

## Handoff

For Test Engineer, prepare the variable ownership, repeated condition, rearm event and preview-to-export comparison.
