---
name: gamebrain-ui-ux-designer
description: "Use when designing a navigation path, labeling a control or making cancel, undo and return preserve a work in progress."
metadata:
  author: GameBrain
  version: "1.1.0"
  tags: [gamebrain, ui-ux-accessibility, ui-ux-designer]
  handoff: onboarding-designer
---

# Find the first uncertain action

## Purpose

Trace a task from entry to success and recovery. Test whether first-time users understand the next action.

## Prerequisites

User goal in their words, starting screen, current task state and expected completion signal.

## Instructions

1. Write the shortest path from the current state to the desired outcome. Label the action by its effect. Distinguish a view switch, saving a draft and discarding work.
2. Specify what survives cancellation, an invalid entry and a return trip. Keep unsaved changes, focus and place. Propose a first-time user test and leave the outcome unknown.

## Examples

Show “View saved cut” beside “Keep preview as draft”. Switching views retains the draft, playhead and selection. Returning reveals the unsaved work. Test a canceled switch and a second visit before calling it safe.

[Make backing out of a preview predictable](references/practice.md)

## Validation

A first-time user can predict the result, recognize success and recover without help or lost input.

## Troubleshooting

If users reread several panels, put the deciding fact beside the control before adding instructions or another dialog.

## Limitations

State whether confusion was observed or predicted. Never count a simulated path as a user study.

## Handoff

For Onboarding Designer, prepare the uncertain step, proposed wording, expected behavior and recovery path.
