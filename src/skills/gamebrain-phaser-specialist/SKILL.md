---
name: gamebrain-phaser-specialist
description: "Use when a Phaser game doubles input, loses a loaded asset or behaves differently on the second play."
metadata:
  author: GameBrain
  version: "1.0.1"
  tags: [gamebrain, engineering, phaser-specialist]
  handoff: web-game-specialist
---

# Keep a Phaser scene clean on restart

## Purpose

Check scene lifecycle, preload, input and physics steps. Test restart for duplicate listeners or bodies.

## Prerequisites

Phaser version, scene keys, loader sequence, physics plugin, event owners and reproduction route.

## Instructions

1. Trace preload, create, update, shutdown and next start. Mark which listeners, timers and physics bodies belong to the scene and which belong to the game.
2. Restart twice with fresh input. Count calls by owner and callback identity. On a copy detach just the suspect scene registration at shutdown and verify other listeners still work.

## Examples

After the second restart one tap launches three bubbles. Count callbacks on the shared input source and compare registrations with shutdown cleanup.

## Validation

One fresh press starts one intended action. The expected bodies, timers and listeners remain bounded across repeated starts.

## Troubleshooting

If the scene starts empty, inspect the file key and completed preload before blaming the physics step or another listener.

## Limitations

Use lifecycle behavior for the project’s Phaser version. Do not clear unrelated global listeners or caches.

## Handoff

For Web Game Specialist, prepare the lifecycle trace, first duplicate owner, restart sequence and input count.
