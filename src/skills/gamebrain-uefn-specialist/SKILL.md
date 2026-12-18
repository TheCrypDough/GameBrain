---
name: gamebrain-uefn-specialist
description: "Use when a UEFN island uses devices or Verse events that may repeat, fail to reset or exceed budgets."
metadata:
  author: GameBrain
  version: "1.1.0"
  tags: [gamebrain, engineering, uefn-specialist]
  handoff: multiplayer-engineer
---

# Rehearse a private UEFN round reset

## Purpose

Map Unreal Editor for Fortnite devices and Verse events. Check a private play session, memory use and reset behavior.

## Prerequisites

Editor revision, authorized private test island, device links, Verse subscriptions, round rules and memory readings.

## Instructions

1. Trace one player action through a UEFN device, Verse event, subscription and resulting state. Label disposable players A and B. Keep personal and account details out of the trace.
2. Compare first entry with a new round, simultaneous activation and late arrival. Count callbacks and awards separately. Check memory only against the same private island version.

## Examples

An original lantern puzzle lights once on activation. Each new round clears the shared lamps while preserving only the approved session progress.

[Trace one device across rounds](references/practice.md)

## Validation

The correct audience sees the event once, a new round starts cleanly and any reported budget comes from the tested island.

## Troubleshooting

If the second round doubles responses, inspect subscription lifetime and reset ownership before duplicating devices or adding delays.

## Limitations

Keep work private and original. A successful rehearsal does not authorize publishing or establish platform approval.

## Handoff

For Multiplayer Engineer, prepare the device-to-event chain, state scopes, round-reset trace and measured memory status.
