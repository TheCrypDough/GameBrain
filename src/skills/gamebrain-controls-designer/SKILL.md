---
name: gamebrain-controls-designer
description: "Use when controls conflict, a held input crosses a menu transition or movement accidentally triggers an action."
metadata:
  author: GameBrain
  version: "1.3.1"
  tags: [gamebrain, game-systems, controls-designer]
  handoff: gameplay-systems-engineer
---

# Map one action across input devices

## Purpose

Map actions to keyboard, controller and touch. Check remapping, reach, focus and conflicting gestures.

## Prerequisites

Action intent, supported devices, focus states, handedness and conflicting gestures.

## Instructions

1. Log device, binding, event order, tick and every action fired. Try each input alone, then both in the same tick in both orders. Compare with presses one tick apart.
2. For conflicting actions, set an explicit priority before dispatch and retest both orders. Each single press must still work once. For movement conflicts, preserve all steering bindings. Give quick use a distinct remappable press that motion alone cannot trigger.

## Examples

A drag turns the view. Releasing outside the pad or opening pause ends the drag. On return the camera waits for a fresh input.

[Save the quick action without a false trigger](references/practice.md)

## Validation

Every supported device can start, finish and cancel the move once. Resuming never repeats the stored press.

### First checks

Trace the wrong action when two inputs arrive together. Keep valid combinations and single actions usable.

- **The winner** Compare the expected winner with the actual action for each order. If the winner changes with order, log which handler ran before priority was resolved.
- **An accidental use** Compare each control alone with a deliberate combination. Expect zero accidental uses and one response to each intended action. During motion, repeat with each steering control.

### Related situation

Stop a held input from firing a second action when a menu opens or closes, dialogue advances or play resumes.

1. Log device, event ID, ordered press and release, focus, active context and dispatched action. Mark the switch. Check if two handlers saw one press or the new context read a held state as a fresh press.
2. Give the original context the press. Consume it and block only that input until release or neutral. Process release and a new press in order even within one frame. The release must do nothing and the fresh press must work exactly once.

- **One press across the switch** Hold through the transition. Compare with releasing before it. Check that nothing else fires on entry or return and that unrelated controls remain responsive.
- **A rapid second tap** Compare holding through the switch with a release and a new press between updates. Inspect individual events. Ignoring a whole frame can swallow the valid tap.

## Troubleshooting

If one gesture also selects a menu item, assign pointer ownership on press and clear it on cancel or focus change.

## Limitations

Do not assume simultaneous keys, sustained pressure or a precise two-finger gesture are available to everyone.

## Handoff

For Gameplay Systems Engineer, prepare the action states, default and alternate bindings, priority conflicts and cancellation checks.
