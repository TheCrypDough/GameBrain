---
name: gamebrain-nintendo-switch-release-specialist
description: "Use when a Nintendo Switch game changes view or controls during handheld, docked or suspended play."
metadata:
  author: GameBrain
  version: "1.2.0"
  tags: [gamebrain, release-distribution, nintendo-switch-release-specialist]
  handoff: console-release-specialist
---

# Keep play continuous between handheld and docked modes

## Purpose

Check Nintendo Switch handheld and docked transitions, controller changes, suspend and readable UI using authorized evidence.

## Prerequisites

Target model and supported modes, private build, allowed controllers, readable UI targets and test state.

## Instructions

1. Log authorized device model, system version, exact build, controller assignment and display mode. At a known checkpoint record the focused item, visible cursor, safe area and legibility. Mark unsupported hardware combinations first.
2. Change one supported mode at a time, then reverse it. Capture focus and first accepted input on both sides of the transition. Separately repeat after controller reconnection and suspend in the same menu.

## Examples

With an inventory item focused, change display mode and controller. The item stays visible and one confirm press makes exactly one selection.

[Recover a cursor across docking](references/practice.md)

## Validation

The same action stays visibly selected and usable by the intended player. Record progress, legibility and any lost or duplicate input per supported transition. Keep missing hardware open.

### First checks

Test focus and controller ownership across handheld and docked display changes.

- **The selected item** Focus a non-default menu item before changing mode. Track its identity and highlight separately. An invisible highlight with working navigation differs from a lost selection.
- **The first press** After the transition, press a single direction on the assigned controller. Record the previous and next focus. A missing or double step points to input routing.

## Troubleshooting

If the layout clips, compare the recalculated viewport and UI scale after transition before shrinking all handheld text.

## Limitations

Use authorized devices and guidance. Do not infer dock support for every model or claim official approval from an emulated result.

## Handoff

For Console Release Specialist, prepare the model and mode matrix, focus and controller results, smallest readable view and remaining device checks.
