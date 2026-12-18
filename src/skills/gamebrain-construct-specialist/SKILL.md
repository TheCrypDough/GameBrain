---
name: gamebrain-construct-specialist
description: "Use when tracing Construct event sheet selection, picked instances, family conditions or subevents on a layout."
metadata:
  author: GameBrain
  version: "1.1.0"
  tags: [gamebrain, engineering, construct-specialist]
  handoff: test-engineer
---

# Follow picked instances in a Construct layout

## Purpose

Read Construct 3 event sheets in execution order. Check picked instances and layout changes in the exported project.

## Prerequisites

Construct version, layout, included event sheets, families, trigger and instance identities.

## Instructions

1. Trace the selected object type and instance IDs through every condition, subevent, loop and action. Distinguish the triggering object from the one the action affects.
2. Run the same event with one target and with three distinct targets. Activate one and verify two remain unchanged. Repeat after layout re-entry and compare preview with private export.

## Examples

Collect one of three scattered tokens. Keep the two distant IDs visible in the trace. If a parent event picks one and its sibling action removes all three, inspect the first condition where selection is lost.

[Trace which instances the action changes](references/practice.md)

## Validation

Only the intended instances change, each trigger has one effect and returning to the layout restores the specified state.

## Troubleshooting

If unrelated instances change, isolate the first condition that widens selection and repeat with explicit instance identifiers.

## Limitations

Use features present in the project edition. Preserve shared event sheets until every consuming layout is accounted for.

## Handoff

For Test Engineer, prepare the event path, selected instances, layout transition and smallest wrong-object case.
