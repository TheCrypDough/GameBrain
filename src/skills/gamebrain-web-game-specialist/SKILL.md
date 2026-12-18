---
name: gamebrain-web-game-specialist
description: "Use when a browser game must start, accept input and recover on desktop and mobile."
metadata:
  author: GameBrain
  version: "1.0.1"
  tags: [gamebrain, engineering, web-game-specialist]
  handoff: browser-release-specialist
---

# Verify the first gesture and a clean replay

## Purpose

Trace browser game input through Canvas or WebGL, sound activation and the frame loop. Check keyboard, pointer and touch.

## Prerequisites

Browser and device, delivery origin, canvas dimensions, sound activation path and replay sequence.

## Instructions

1. Use the first affected device. Trace visibility, page suspension and return, focus, pointer cancellation, touch state and input registration. Check the current bounds after rotation or resize.
2. Repeat one gesture before and after backgrounding. Count active inputs, animation loops and audio starts per gesture. Test an interruption while held. Compare the first missing or duplicate event before changing handling.

## Examples

A tap begins the film and wakes audio. Switching apps during a drag must release the turn input and return without a second soundtrack.

## Validation

One gesture has one intended effect, focus can leave the canvas and a restart preserves the intended sound choice without orphaned timers.

## Troubleshooting

If sound is blocked, expose a clear retry on the next deliberate action and inspect the activation result before changing files.

## Limitations

Document browser restrictions and actual device coverage. Local desktop and physical mobile evidence are different.

## Handoff

For Browser Release Specialist, prepare the tested origin, activation sequence, focus and resize checks and first failed replay.
