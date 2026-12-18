---
name: gamebrain-phaser-specialist
description: "Use when a Phaser game doubles input, loses a loaded asset or behaves differently on the second play."
metadata:
  author: GameBrain
  version: "1.1.0"
  tags: [gamebrain, engineering, phaser-specialist]
  handoff: web-game-specialist
---

# Keep a Phaser scene clean on restart

## Purpose

Check scene lifecycle, preload, input and physics steps. Test restart for duplicate listeners or bodies.

## Prerequisites

Phaser version, scene keys, loader sequence, physics plugin, event owners and reproduction route.

## Instructions

1. Count before changing handlers. Mark each scene start, shutdown and restart. Trace registration, removal and actual calls by callback identity and owning scene or game emitter for each sound, key and timer.
2. Repeat two restarts with one fresh input each. Compare active owners and call counts with the first run. Only then isolate one persistent registration on a copy and verify unrelated listeners still work.

## Examples

After the second restart one tap launches three bubbles. Count callbacks on the shared input source and compare registrations with shutdown cleanup.

[Find a listener that outlives its scene](references/practice.md)

## Validation

One fresh press starts one intended action. The expected bodies, timers and listeners remain bounded across repeated starts.

## Troubleshooting

If the scene starts empty, inspect the file key and completed preload before blaming the physics step or another listener.

## Limitations

Use lifecycle behavior for the project’s Phaser version. Do not clear unrelated global listeners or caches.

## Handoff

For Web Game Specialist, prepare the lifecycle trace, first duplicate owner, restart sequence and input count.
