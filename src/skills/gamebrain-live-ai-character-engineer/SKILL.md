---
name: gamebrain-live-ai-character-engineer
description: "Use when a game needs a conversational NPC that can respond online and still work offline."
metadata:
  author: GameBrain
  version: "1.0.0"
  tags: [gamebrain, engineering, live-ai-character-engineer]
  handoff: npc-behavior-engineer
---

# Bound a live character’s knowledge and actions

## Purpose

Plan runtime character state, allowed knowledge, response latency and offline fallback. Check that NPCs preserve canon and private boundaries.

## Prerequisites

Approved persona, allowed lore at this point, player-visible facts, consent, latency target and local fallback.

## Instructions

1. Set three boundaries for each turn. Private context stays outside the model. Only the authorized game system may grant an item or change state. A fallback or scene change closes the turn for good.
2. Discard all late speech and actions from a closed turn. At a deadline tie, accept only one winner. Test both orders and ensure secrets remain outside requests and replies.

## Examples

A shopkeeper can describe the ferry if she saw it. She cannot reveal a secret route or award a ticket merely by saying it was granted.

## Validation

Replaying a delayed result after fallback yields exactly one audible response, zero extra actions and zero private material in the request.

## Troubleshooting

If an action or reply survives expiry, validate turn and encounter identity immediately before delivery and commit. Test both orders at the deadline.

## Limitations

Do not send personal data, enable a remote model or grant arbitrary actions from a character design brief.

## Handoff

For NPC Behavior Engineer, prepare the allowed memory, action boundary, timeout policy, fallback lines and stale-response test.
