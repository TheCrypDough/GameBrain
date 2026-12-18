---
name: gamebrain-linux-release-specialist
description: "Use when a Linux build or Studio migration needs native Omarchy, Wayland and data-path evidence."
metadata:
  author: GameBrain
  version: "1.2.1"
  tags: [gamebrain, release-distribution, linux-release-specialist]
  handoff: independent-evidence-reviewer
---

# Prove native Omarchy launch and relocated recovery

## Purpose

Plan native Omarchy and Linux runs. Check Wayland input, graphics, audio, XDG data paths and a relocated restore on the target system.

## Prerequisites

Package revision, native distribution and session, architecture, graphics and audio backends, isolated state directory and backup identity.

## Instructions

1. Keep workers stopped. Restore studio.sqlite and assets together on Linux with the old root unavailable. Record OS, path, revision, pinned Library item, paused jobs and delivery count. Hash the restored attachment against its original digest.
2. Open the revision and attachment privately. Quit fully and reopen from the new path. Verify bytes, held jobs and deliveries both times. Test Wayland and audio separately. Verify Omarchy claims on physical Omarchy.

## Examples

A project restored under a second state root must open its pinned take from the new assets folder even when the original is unavailable.

[Move the Library and keep the queue quiet](references/practice.md)

## Validation

The exact attachment opens without the old root. Paused work stays paused across process restart with zero new deliveries. An actual resume is outside this test.

### First checks

Verify a relocated Linux Studio restore with Library attachments and held work.

- **The offline attachment** Make the previous root unavailable to the rehearsal copy. The known revision must still load the same media locally. Record original and restored hashes side by side.
- **The cold restart** With workers held, quit the rehearsal copy completely. Restart just that copy and compare task IDs, state and delivery history before opening the project.

## Troubleshooting

If data is missing, check GAMEBRAIN_DATA_DIR before XDG_STATE_HOME and its default. Avoid inventing paths or interface names.

## Limitations

Keep Windows, Ubuntu WSL and physical Omarchy results separate. Never replace the owner’s active database, assets or recovery archive for a rehearsal.

## Handoff

For Independent Evidence Reviewer, prepare the native host details, type of state location, input and audio checks, relocated record and asset result.
