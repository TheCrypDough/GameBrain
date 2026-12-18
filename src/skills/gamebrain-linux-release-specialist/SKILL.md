---
name: gamebrain-linux-release-specialist
description: "Use when a Linux build or Studio migration needs native Omarchy, Wayland and data-path evidence."
metadata:
  author: GameBrain
  version: "1.0.0"
  tags: [gamebrain, release-distribution, linux-release-specialist]
  handoff: independent-evidence-reviewer
---

# Prove native Omarchy launch and relocated recovery

## Purpose

Plan native Omarchy and Linux runs. Check Wayland input, graphics, audio, XDG data paths and a relocated restore on the target system.

## Prerequisites

Package revision, native distribution and session, architecture, graphics and audio backends, isolated state directory and backup identity.

## Instructions

1. On a physical Omarchy install record the version. Restore a stopped backup to a new location. Open the correct project and compare the pinned file by hash.
2. Keep paused tasks stopped through restore and restart. Test Wayland input and sound as the regular user. Label WSL checks as rehearsal only.

## Examples

A project restored under a second state root must open its pinned take from the new assets folder even when the original is unavailable.

## Validation

A held mission is still paused with nothing dispatched. Require the relocated files, pinned digest and native run. Keep unobserved checks open.

## Troubleshooting

If data is missing, check GAMEBRAIN_DATA_DIR before XDG_STATE_HOME and its default. Avoid inventing paths or interface names.

## Limitations

Keep Windows, Ubuntu WSL and physical Omarchy results separate. Never replace the owner’s active database, assets or recovery archive for a rehearsal.

## Handoff

For Independent Evidence Reviewer, prepare the native host details, type of state location, input and audio checks, relocated record and asset result.
