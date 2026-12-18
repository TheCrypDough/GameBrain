---
name: gamebrain-editor-automation-specialist
description: "Use when a creator wants repeatable editor work without damaging unrelated scene objects."
metadata:
  author: GameBrain
  version: "1.1.0"
  tags: [gamebrain, engineering, editor-automation-specialist]
  handoff: test-engineer
---

# Rehearse a reversible editor change

## Purpose

Plan reversible editor manipulation on a copy. Name the exact objects, expected diff, undo and reopen check.

## Prerequisites

Exact editor version, isolated working copy, object identities, desired before and after state and undo mechanism.

## Instructions

1. Resolve identities, hierarchy and shared references. Keep the shared source intact. For a subset, prefer an instance override or a separate copy assigned only to the chosen objects.
2. Show a dry preview listing affected and protected IDs. Compare one approved edit, repeat, undo and clean reopen. Check references and the unchanged objects as well as appearance.

## Examples

Reposition two lamps identified by stable scene IDs. A third lamp with the same display name stays fixed and a second run makes no additional move.

[Move only selected lights](references/practice.md)

## Validation

Only the requested properties differ, a repeated run is predictable and undo plus reopen restores the expected state.

## Troubleshooting

If targets are ambiguous or a shared prefab changes, stop the edit plan at the selection step and isolate the intended instances.

## Limitations

A proposed editor command grants no access. Preserve originals and never execute unreviewed macros or file-wide substitutions.

## Handoff

For Test Engineer, prepare the selection evidence, expected diff, replay and undo checks and remaining ambiguity.
