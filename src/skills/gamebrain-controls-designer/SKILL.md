---
name: gamebrain-controls-designer
description: "Use when a move must work with keyboard, controller and touch without colliding with other controls."
metadata:
  author: GameBrain
  version: "1.2.1"
  tags: [gamebrain, game-systems, controls-designer]
  handoff: gameplay-systems-engineer
---

# Map one action across input devices

## Purpose

Map actions to keyboard, controller and touch. Check remapping, reach, focus and conflicting gestures.

## Prerequisites

Action intent, supported devices, focus states, handedness and conflicting gestures.

## Instructions

1. Preserve all movement bindings. Move quick use to a dedicated, remappable input. Define what arms, confirms or cancels one use. Resolve simultaneous events before dispatch.
2. Try a press and flick together on each stick. Motion must not fire. Trigger one intentional use, interrupt another with focus loss and verify no stale event on return.

## Examples

A drag turns the view. Releasing outside the pad or opening pause ends the drag. On return the camera waits for a fresh input.

[Save the quick action without a false trigger](references/practice.md)

## Validation

Every supported device can start, finish and cancel the move once. Resuming never repeats the stored press.

### First checks

Stop accidental actions from simultaneous stick and button input without losing quick use.

- **An input conflict** Log motion and button edges in the same update in both orders. Reserve steering for movement. A stick motion alone must never confirm the other action.
- **A stale press** Press a dedicated action while active, lose focus before release and return. Clear any armed state on focus loss. The next deliberate press must work once.

## Troubleshooting

If one gesture also selects a menu item, assign pointer ownership on press and clear it on cancel or focus change.

## Limitations

Do not assume simultaneous keys, sustained pressure or a precise two-finger gesture are available to everyone.

## Handoff

For Gameplay Systems Engineer, prepare the action states, default and alternate bindings, priority conflicts and cancellation checks.
