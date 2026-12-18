---
name: gamebrain-linux-release-specialist
description: "Use when a Linux build or Studio migration needs native Omarchy, Wayland and data-path evidence."
metadata:
  author: GameBrain
  version: "1.2.0"
  tags: [gamebrain, release-distribution, linux-release-specialist]
  handoff: independent-evidence-reviewer
---

# Prove native Omarchy launch and relocated recovery

## Purpose

Plan native Omarchy and Linux runs. Check Wayland input, graphics, audio, XDG data paths and a relocated restore on the target system.

## Prerequisites

Package revision, native distribution and session, architecture, graphics and audio backends, isolated state directory and backup identity.

## Instructions

1. Keep dispatch stopped. Restore studio.sqlite and its managed assets together under a fresh state root on physical Omarchy. Record the OS, path, revision, pinned Library item and expected digest with the original paused task states and delivery count.
2. Open the saved revision and its attachment privately, compare bytes, then fully quit and restart Studio with dispatch held. Reopen from the new path. Compare the same digest, held work and deliveries again. Exercise Wayland controls and audio separately.

## Examples

A project restored under a second state root must open its pinned take from the new assets folder even when the original is unavailable.

[Move the Library and keep the queue quiet](references/practice.md)

## Validation

The exact attachment opens without the old root. Paused work stays paused across process restart with zero new deliveries. An actual resume is outside this test.

### First checks

Verify a relocated native Omarchy restore with Library attachments and paused work.

- **The offline attachment** Make the previous root unavailable to the rehearsal copy. The known revision must still load the same media locally. Record original and restored hashes side by side.
- **The cold restart** With workers held, quit the rehearsal copy completely. Restart just that copy and compare task IDs, state and delivery history before opening the project.

## Troubleshooting

If data is missing, check GAMEBRAIN_DATA_DIR before XDG_STATE_HOME and its default. Avoid inventing paths or interface names.

## Limitations

Keep Windows, Ubuntu WSL and physical Omarchy results separate. Never replace the owner’s active database, assets or recovery archive for a rehearsal.

## Handoff

For Independent Evidence Reviewer, prepare the native host details, type of state location, input and audio checks, relocated record and asset result.
