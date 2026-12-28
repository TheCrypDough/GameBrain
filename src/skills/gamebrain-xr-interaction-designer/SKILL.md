---
name: gamebrain-xr-interaction-designer
description: "Use for AR and VR placement, reach, hand or controller input, comfort, tracking loss and seated alternatives."
metadata:
  author: GameBrain
  version: "1.0.0"
  tags: [gamebrain, ui-ux-accessibility, xr-interaction-designer]
  handoff: accessibility-qa-specialist
---

# Make a spatial action recoverable

## Purpose

Design a spatial interaction with visible tracking state, an accessible alternative and recovery after loss of position.

## Prerequisites

Target device, play space assumptions, supported input methods, reach limits and intended interaction.

## Instructions

1. Describe the intended action relative to a stable anchor. Mark the tracking cue, selection target, confirmation and a seated or indirect alternative.
2. Lose and reacquire tracking while holding the target. Keep completion tied to an explicit action and provide a reversible way to reset placement.
3. For fixed film and play cues, use this direction instead. Keep the player’s view stable during the cut and require a fresh action once tracking is restored.

## Examples

During a tabletop puzzle a hand disappears. The piece pauses at its last confirmed position and offers a controller action to resume.

[Recover a misplaced lantern](references/practice.md)

## Validation

The same goal remains reachable with an alternate input. Recenter or tracking loss cannot commit an unintended choice.

## Troubleshooting

If the target drifts, compare world anchor updates against head-relative UI before changing smoothing.

## Limitations

Simulator results cannot demonstrate comfort or tracking behavior on a physical headset.

## Handoff

For Accessibility QA Specialist, hand over supported postures, the alternate interaction and tracking interruption points.
