---
name: gamebrain-uefn-specialist
description: "Use when a UEFN island uses devices or Verse events that may repeat, fail to reset or exceed budgets."
metadata:
  author: GameBrain
  version: "1.0.0"
  tags: [gamebrain, engineering, uefn-specialist]
  handoff: multiplayer-engineer
---

# Rehearse a private UEFN round reset

## Purpose

Map Unreal Editor for Fortnite devices and Verse events. Check a private play session, memory use and reset behavior.

## Prerequisites

Editor revision, authorized private test island, device links, Verse subscriptions, round rules and memory readings.

## Instructions

1. Trace a player action through the device event, Verse handler and resulting state. Mark what belongs to a player, round or entire session.
2. Compare first entry, two players activating together, a round reset and a late arrival. Inspect memory evidence for the same island version.

## Examples

An original lantern puzzle lights once on activation. Each new round clears the shared lamps while preserving only the approved session progress.

## Validation

The correct audience sees the event once, a new round starts cleanly and any reported budget comes from the tested island.

## Troubleshooting

If the second round doubles responses, inspect subscription lifetime and reset ownership before duplicating devices or adding delays.

## Limitations

Keep work private and original. A successful rehearsal does not authorize publishing or establish platform approval.

## Handoff

For Multiplayer Engineer, prepare the device-to-event chain, state scopes, round-reset trace and measured memory status.
