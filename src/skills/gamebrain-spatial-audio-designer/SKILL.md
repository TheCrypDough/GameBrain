---
name: gamebrain-spatial-audio-designer
description: "Use when a sound source changes position, crosses a cut or must remain findable as the player turns."
metadata:
  author: GameBrain
  version: "1.0.0"
  tags: [gamebrain, audio-performance, spatial-audio-designer]
  handoff: audio-mixer
---

# Keep a sound in the right place

## Purpose

Place an emitter relative to a listener. Design distance, obstruction and the fallback cue for a moving camera or player.

## Prerequisites

A sound event, its source, listener position, route or camera cut, obstructions and a way to convey the cue without stereo.

## Instructions

1. Place the listener and the source separately. Decide what follows the camera, what follows the actor and what stays in the world.
2. Compare near and far positions. Change just the direct sound at a doorway first. Keep the important event distinct from the background.
3. For fixed film and play cues, use this direction instead. Preserve the source through a cut and a turn in play. Check the nearest and farthest positions, then try mono and the visual fallback.

## Examples

A loose sign rattles above a stall. Keep it attached to the stall as the player turns. Beyond the arch, soften the rattle and show a moving shadow.

[One bell at two windows](references/practice.md)

## Validation

The listener can track the event on approach and after turning away. In mono or with sound muted, a second cue still communicates the change.

## Troubleshooting

If the source follows the screen, verify the listener and emitter spaces. When an obstruction changes, smooth the transition before adding more effects.

## Limitations

A proposed path is a listening design. Engine behavior, device playback, headphone rendering and room simulation require their own checks.

## Handoff

For Audio Mixer, give a listener path, foreground cue, near and far comparisons, obstruction and the mono fallback.
