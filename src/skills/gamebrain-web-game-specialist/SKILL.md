---
name: gamebrain-web-game-specialist
description: "Use when a browser game must start, accept input and recover on desktop and mobile."
metadata:
  author: GameBrain
  version: "1.1.0"
  tags: [gamebrain, engineering, web-game-specialist]
  handoff: browser-release-specialist
---

# Verify the first gesture and a clean replay

## Purpose

Trace browser game input through Canvas or WebGL, sound activation and the frame loop. Check keyboard, pointer and touch.

## Prerequisites

Browser and device, delivery origin, canvas dimensions, sound activation path and replay sequence.

## Instructions

1. Use the affected phone and a repeatable gesture. Record visibility, focus, pointer cancellation, pending touches, active listeners and current bounds before backgrounding, on return and on the first resumed animation frame.
2. Repeat once with a held gesture and once with all fingers lifted. Compare fresh tap delivery, loop count and any audio starts against the first run. Verify observed events before naming a browser-specific cause.

## Examples

A tap begins the film and wakes audio. Switching apps during a drag must release the turn input and return without a second soundtrack.

[Trace the first input on resume](references/practice.md)

## Validation

One gesture has one intended effect, focus can leave the canvas and a restart preserves the intended sound choice without orphaned timers.

## Troubleshooting

If sound is blocked, expose a clear retry on the next deliberate action and inspect the activation result before changing files.

## Limitations

Document browser restrictions and actual device coverage. Local desktop and physical mobile evidence are different.

## Handoff

For Browser Release Specialist, prepare the tested origin, activation sequence, focus and resize checks and first failed replay.
