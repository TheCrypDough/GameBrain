---
name: gamebrain-live-operations-engineer
description: "Use when a time-limited online event, service configuration or compatibility window needs a rollout and recovery plan."
metadata:
  author: GameBrain
  version: "1.0.0"
  tags: [gamebrain, engineering, live-operations-engineer]
  handoff: online-services-engineer
---

# Rehearse a reversible live event

## Purpose

Plan live event transitions, compatibility checks, operational signals and rollback without corrupting earned player progress.

## Prerequisites

Event window, eligible client versions, saved state rules, reward ownership and existing operational evidence.

## Instructions

1. Write the event states before, during and after the window. Name the authoritative clock and the unique record for a completed grant.
2. Rehearse an older client, a late reconnect and a rollback after a reward. Keep reconciled grants separate from reversible presentation settings.
3. For fixed film and play cues, use this direction instead. Separate the film announcing the event from the server record that authorizes the player action.

## Examples

A weekend challenge closes while a player is offline. The earned badge remains claimable exactly once after reconnect.

[Close a challenge during a reconnect](references/practice.md)

## Validation

The state table covers old clients, reconnects and rollback. A repeated claim has the same final account result.

## Troubleshooting

If a replay doubles a reward, compare the grant record with the acknowledgement boundary before changing eligibility.

## Limitations

Use synthetic accounts for rehearsal. Publishing, production access and live configuration changes require separate authority.

## Handoff

For Online Services Engineer, provide the event window, compatibility cases and interrupted grant sequence for verification.
