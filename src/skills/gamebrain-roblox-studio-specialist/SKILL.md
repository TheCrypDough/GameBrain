---
name: gamebrain-roblox-studio-specialist
description: "Use when a Roblox interaction must replicate reliably across players and character respawns."
metadata:
  author: GameBrain
  version: "1.2.0"
  tags: [gamebrain, engineering, roblox-studio-specialist]
  handoff: multiplayer-engineer
---

# Check shared state with two Studio clients

## Purpose

Separate Luau client and server responsibilities. Test replication with multiple players in Studio before release.

## Prerequisites

A small Roblox Studio place, the server-owned object, the LocalScript and server Script responsibilities, expected behavior on character respawn, and the number of test clients.

## Instructions

1. Use a private server with two test clients and distinct starting scores. Record both server-side player records, the shared object and each client’s display before and after one valid claim. Set the expected recipient.
2. Compare simultaneous claims, a duplicate request, respawn and a late join. If only the views change together, inspect presentation. If both server records change, trace the award target. Keep score and health separate.

## Examples

Two players ring the same festival bell in the same moment. The shared counter changes once and both hear the agreed response.

[Follow one award from server to clients](references/practice.md)

## Validation

Server state and visible results agree after re-entry. Personal hints stay local and the shared reward has one owner.

## Troubleshooting

If one client differs, run a local server with two clients. Track the RemoteEvent, the server’s accepted value on the replicated instance and what each LocalScript displays. Respawn a character and check for duplicate listeners left by the previous character. Join late to confirm that current world state reaches a client that missed the original event.

## Limitations

Use isolated test data. Do not publish a place, touch real balances or infer production-scale reliability from two clients.

## Handoff

For Multiplayer Engineer, prepare the authority split, simultaneous-input trace, late-join state and client differences.
