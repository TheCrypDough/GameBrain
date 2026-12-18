---
name: gamebrain-roblox-studio-specialist
description: "Use when a Roblox interaction must replicate reliably across players and character respawns."
metadata:
  author: GameBrain
  version: "1.1.0"
  tags: [gamebrain, engineering, roblox-studio-specialist]
  handoff: multiplayer-engineer
---

# Check shared state with two Studio clients

## Purpose

Separate Luau client and server responsibilities. Test replication with multiple players in Studio before release.

## Prerequisites

Place revision, Luau scripts, event ownership, intended public state, client feedback and test setup.

## Instructions

1. Use a private server with two test clients and distinct starting scores. Record both server-side player records, the shared object and each client’s display before and after one valid claim. Set the expected recipient.
2. Compare simultaneous claims, a duplicate request, respawn and a late join. If only the views change together, inspect presentation. If both server records change, trace the award target. Keep score and health separate.

## Examples

Two players ring the same festival bell in the same moment. The shared counter changes once and both hear the agreed response.

[Follow one award from server to clients](references/practice.md)

## Validation

Server state and visible results agree after re-entry. Personal hints stay local and the shared reward has one owner.

## Troubleshooting

If views diverge, compare the server event and subsequent replication with local prediction before adding another broadcast.

## Limitations

Use isolated test data. Do not publish a place, touch real balances or infer production-scale reliability from two clients.

## Handoff

For Multiplayer Engineer, prepare the authority split, simultaneous-input trace, late-join state and client differences.
