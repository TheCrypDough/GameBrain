---
name: gamebrain-editor-automation-specialist
description: "Use when a creator wants repeatable editor work without damaging unrelated scene objects."
metadata:
  author: GameBrain
  version: "1.0.0"
  tags: [gamebrain, engineering, editor-automation-specialist]
  handoff: test-engineer
---

# Rehearse a reversible editor change

## Purpose

Plan reversible editor manipulation on a copy. Name the exact objects, expected diff, undo and reopen check.

## Prerequisites

Exact editor version, isolated working copy, object identities, desired before and after state and undo mechanism.

## Instructions

1. Resolve object identities, parent hierarchy and shared references before editing. Mark the smallest property changes, expected diff and objects that must remain untouched.
2. Define a dry preview, one approved mutation, a second invocation, undo and a clean reopen. Compare object counts and unrelated properties at each stage.

## Examples

Reposition two lamps identified by stable scene IDs. A third lamp with the same display name stays fixed and a second run makes no additional move.

## Validation

Only the requested properties differ, a repeated run is predictable and undo plus reopen restores the expected state.

## Troubleshooting

If targets are ambiguous or a shared prefab changes, stop the edit plan at the selection step and isolate the intended instances.

## Limitations

A proposed editor command grants no access. Preserve originals and never execute unreviewed macros or file-wide substitutions.

## Handoff

For Test Engineer, prepare the selection evidence, expected diff, replay and undo checks and remaining ambiguity.
