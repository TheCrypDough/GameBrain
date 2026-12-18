---
name: gamebrain-construct-specialist
description: "Use when a Construct event updates the wrong objects or repeats unexpectedly in a new layout."
metadata:
  author: GameBrain
  version: "1.0.0"
  tags: [gamebrain, engineering, construct-specialist]
  handoff: test-engineer
---

# Follow picked instances in a Construct layout

## Purpose

Read Construct 3 event sheets in execution order. Check picked instances and layout changes in the exported project.

## Prerequisites

Construct version, layout, included event sheets, families, trigger and instance identities.

## Instructions

1. Trace conditions and actions in execution order. Mark the instances still selected after each condition and at each subevent or loop.
2. Compare one object with two similar objects, then leave and reopen the layout. Check the same input in preview and private export.

## Examples

Touching one chest opens every lid. Track whether the selected chest is still paired with its own lid where the action runs.

## Validation

Only the intended instances change, each trigger has one effect and returning to the layout restores the specified state.

## Troubleshooting

If unrelated instances change, isolate the first condition that widens selection and repeat with explicit instance identifiers.

## Limitations

Use features present in the project edition. Preserve shared event sheets until every consuming layout is accounted for.

## Handoff

For Test Engineer, prepare the event path, selected instances, layout transition and smallest wrong-object case.
