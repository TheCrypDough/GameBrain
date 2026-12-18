---
name: gamebrain-linux-release-specialist
description: "Use when a Linux build or Studio migration needs native Omarchy, Wayland and data-path evidence."
metadata:
  author: GameBrain
  version: "1.0.1"
  tags: [gamebrain, release-distribution, linux-release-specialist]
  handoff: independent-evidence-reviewer
---

# Prove native Omarchy launch and relocated recovery

## Purpose

Plan native Omarchy and Linux runs. Check Wayland input, graphics, audio, XDG data paths and a relocated restore on the target system.

## Prerequisites

Package revision, native distribution and session, architecture, graphics and audio backends, isolated state directory and backup identity.

## Instructions

1. Keep dispatch stopped throughout. Restore a stopped backup into a new directory under a normal account. On physical Omarchy record the version and compare the project, revision and pinned media digest.
2. Reopen with dispatch held. Check every previously paused task remains paused and no job was delivered. Test local Wayland controls and audio independently. Report WSL as a rehearsal only.

## Examples

A project restored under a second state root must open its pinned take from the new assets folder even when the original is unavailable.

## Validation

Opening an attachment alone is insufficient. Require matching content, a second private reopen, the same held task state and zero dispatches. An actual resume is outside this test.

## Troubleshooting

If data is missing, check GAMEBRAIN_DATA_DIR before XDG_STATE_HOME and its default. Avoid inventing paths or interface names.

## Limitations

Keep Windows, Ubuntu WSL and physical Omarchy results separate. Never replace the owner’s active database, assets or recovery archive for a rehearsal.

## Handoff

For Independent Evidence Reviewer, prepare the native host details, type of state location, input and audio checks, relocated record and asset result.
