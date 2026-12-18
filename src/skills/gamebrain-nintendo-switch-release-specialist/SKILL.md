---
name: gamebrain-nintendo-switch-release-specialist
description: "Use when a Nintendo Switch game changes view or controls during handheld, docked or suspended play."
metadata:
  author: GameBrain
  version: "1.1.0"
  tags: [gamebrain, release-distribution, nintendo-switch-release-specialist]
  handoff: console-release-specialist
---

# Keep play continuous between handheld and docked modes

## Purpose

Check Nintendo Switch handheld and docked transitions, controller changes, suspend and readable UI using authorized evidence.

## Prerequisites

Target model and supported modes, private build, allowed controllers, readable UI targets and test state.

## Instructions

1. Set a recognizable checkpoint and capture the active input, focus, safe area and text size. Name unsupported mode combinations before planning the comparison.
2. Transition between supported modes, reconnect or change controllers, suspend mid-menu and resume. Check the smallest view and first active input after each step.

## Examples

With an inventory item focused, change display mode and controller. The item stays visible and one confirm press makes exactly one selection.

[Recover a cursor across docking](references/practice.md)

## Validation

Each supported mode preserves progress, readable choices and controller ownership. Unknown or unavailable hardware remains listed separately.

## Troubleshooting

If the layout clips, compare the recalculated viewport and UI scale after transition before shrinking all handheld text.

## Limitations

Use authorized devices and guidance. Do not infer dock support for every model or claim official approval from an emulated result.

## Handoff

For Console Release Specialist, prepare the model and mode matrix, focus and controller results, smallest readable view and remaining device checks.
