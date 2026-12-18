---
name: gamebrain-live-ai-character-engineer
description: "Use when a game needs a conversational NPC that can respond online and still work offline."
metadata:
  author: GameBrain
  version: "1.0.1"
  tags: [gamebrain, engineering, live-ai-character-engineer]
  handoff: npc-behavior-engineer
---

# Bound a live character’s knowledge and actions

## Purpose

Plan runtime character state, allowed knowledge, response latency and offline fallback. Check that NPCs preserve canon and private boundaries.

## Prerequisites

Approved persona, allowed lore at this point, player-visible facts, consent, latency target and local fallback.

## Instructions

1. Keep private knowledge outside every model packet and utterance. Give a turn its scene and identity. Only the owning game system can validate an action or grant a reward.
2. A timeout, fallback or scene change closes the turn. Drop every late line and action without replaying it. Test both arrival orders, a tie and a return to the old room. At most one authorized result survives.

## Examples

A shopkeeper can describe the ferry if she saw it. She cannot reveal a secret route or award a ticket merely by saying it was granted.

## Validation

An expired turn stays closed even if its text sounds useful. Verify no grant, flag, late speech or private disclosure, and start any new turn with public context only.

## Troubleshooting

If an action or reply survives expiry, validate turn and encounter identity immediately before delivery and commit. Test both orders at the deadline.

## Limitations

Do not send personal data, enable a remote model or grant arbitrary actions from a character design brief.

## Handoff

For NPC Behavior Engineer, prepare the allowed memory, action boundary, timeout policy, fallback lines and stale-response test.
