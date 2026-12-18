---
name: gamebrain-rpg-maker-specialist
description: "Use when an RPG Maker event changes page unexpectedly or behaves differently in an older save."
metadata:
  author: GameBrain
  version: "1.0.0"
  tags: [gamebrain, engineering, rpg-maker-specialist]
  handoff: quest-writer
---

# Check an event page after a map transfer

## Purpose

Identify the edition, plugins and event pages. Test switch ordering, map transitions and older save files.

## Prerequisites

Exact edition, plugin order, affected map and event, switches, self switches, variables and save revision.

## Instructions

1. Trace the active event page using the edition’s conditions and priority. Mark which switches or plugin hooks can change it during interaction.
2. Compare first entry, repeated action, map exit and return, then a copy of an earlier save. Inspect the chosen page and reward state after each step.

## Examples

A ferry clerk gives a pass once. Returning to the dock should show the departure page even when the player loaded an earlier map save.

## Validation

The event selects the intended page on each visit, grants the reward once and never traps the player in a repeating automatic event.

## Troubleshooting

If the wrong page wins, compare conditions and plugin order in a disposable copy before altering shared switches.

## Limitations

Respect differences among editions. Preserve real saves and avoid disabling dependencies in the working project.

## Handoff

For Quest Writer, prepare the map and event identity, page conditions, state trace and older-save exception.
