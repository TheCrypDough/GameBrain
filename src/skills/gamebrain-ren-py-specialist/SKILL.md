---
name: gamebrain-ren-py-specialist
description: "Use when a Ren’Py script revision changes a choice, label or save-dependent scene."
metadata:
  author: GameBrain
  version: "1.1.0"
  tags: [gamebrain, engineering, ren-py-specialist]
  handoff: narrative-continuity-specialist
---

# Preserve a visual novel route through rollback

## Purpose

Check visual novel labels, choices, dialogue presentation and rollback. Verify save compatibility across a script edit.

## Prerequisites

Ren’Py version, script revisions, labels, route variables, dialogue layout and copies of representative saves.

## Instructions

1. Track the exact story variable behind a line. Distinguish playthrough state from persistent data across games. A choice undone by rollback may need to lose its effect. Check the intended rule.
2. Use a disposable profile to compare the branch taken directly, a rollback through the choice and loading a pre-choice save. Note which operation first changes the next line. Preserve gallery progress and copies of older saves.

## Examples

A passenger trusts the player on one route. Rolling back and choosing a different reply should remove that trust without deleting unrelated gallery progress.

[Separate story memory from persistent data](references/practice.md)

## Validation

The chosen route, displayed dialogue and remembered state agree after each supported operation. Record incompatible saves explicitly.

## Troubleshooting

If an older save lacks a value, locate the introduction of that variable and test a safe default on a copy before changing the script.

## Limitations

Do not rewrite owner saves or promise compatibility across engine versions without evidence. Preserve intended rollback restrictions.

## Handoff

For Narrative Continuity Specialist, prepare the script revision, choice and label path, saved variables and any divergent line.
