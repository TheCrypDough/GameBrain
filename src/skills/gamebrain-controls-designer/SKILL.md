---
name: gamebrain-controls-designer
description: "Use when a move must work with keyboard, controller and touch without colliding with other controls."
metadata:
  author: GameBrain
  version: "1.0.0"
  tags: [gamebrain, game-systems, controls-designer]
  handoff: gameplay-systems-engineer
---

# Map one action across input devices

## Purpose

Map actions to keyboard, controller and touch. Check remapping, reach, focus and conflicting gestures.

## Prerequisites

Action intent, supported devices, focus states, handedness and conflicting gestures.

## Instructions

1. Define press, hold, release and cancel behavior independently of physical bindings. Map each to a reachable default and remappable equivalent.
2. Test a device switch mid-action, focus loss, a second touch and a menu opening. Keep prompts synchronized with current bindings.

## Examples

A drag turns the view. Releasing outside the pad or opening pause ends the drag. On return the camera waits for a fresh input.

## Validation

Every supported device can start, finish and cancel the move once. Resuming never repeats the stored press.

## Troubleshooting

If one gesture also selects a menu item, assign pointer ownership on press and clear it on cancel or focus change.

## Limitations

Do not assume simultaneous keys, sustained pressure or a precise two-finger gesture are available to everyone.

## Handoff

For Gameplay Systems Engineer, prepare the action states, default and alternate bindings, priority conflicts and cancellation checks.
