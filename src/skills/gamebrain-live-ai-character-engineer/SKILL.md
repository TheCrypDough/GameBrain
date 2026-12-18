---
name: gamebrain-live-ai-character-engineer
description: "Use when a conversational character needs cancellation, a private memory boundary or a validated transition from generated speech to game state."
metadata:
  author: GameBrain
  version: "1.1.0"
  tags: [gamebrain, engineering, live-ai-character-engineer]
  handoff: npc-behavior-engineer
---

# Bound a live character’s knowledge and actions

## Purpose

Plan runtime character state, allowed knowledge, response latency and offline fallback. Check that NPCs preserve canon and private boundaries.

## Prerequisites

Approved persona, allowed lore at this point, player-visible facts, consent, latency target and local fallback.

## Instructions

1. Bind a turn to the current scene visit and character. Keep hidden facts out of the model input. The owning game system alone may validate and grant an effect once.
2. Expire on timeout, fallback or departure. Drop stale lines and effects. Preserve the player’s new location and state. Test both arrival orders, a tie and re-entry. A new visit never reopens the old turn.

## Examples

A hotel clerk’s reply arrives after the guest changes floors. Discard the entire answer and proposed room upgrade. On return, start a new turn using only currently permitted facts. No travel or inventory change follows from the expired answer.

[Resolve a race between a line and a door](references/practice.md)

## Validation

An expired turn stays closed even if its text sounds useful. Verify no grant, flag, late speech or private disclosure, and start any new turn with public context only.

## Troubleshooting

If an action or reply survives expiry, validate turn and encounter identity immediately before delivery and commit. Test both orders at the deadline.

## Limitations

Do not send personal data, enable a remote model or grant arbitrary actions from a character design brief.

## Handoff

For NPC Behavior Engineer, prepare the allowed memory, action boundary, timeout policy, fallback lines and stale-response test.
