---
name: gamebrain-three-js-specialist
description: "Use when a Three.js view has stretched framing, missed touch input or growing GPU use after replay."
metadata:
  author: GameBrain
  version: "1.0.0"
  tags: [gamebrain, engineering, three-js-specialist]
  handoff: web-game-specialist
---

# Keep a Three.js scene stable across resize and replay

## Purpose

Review the Three.js scene graph, loaders, materials and render loop. Check resize, GPU resource disposal and touch interaction.

## Prerequisites

Three.js revision, renderer and loader versions, camera type, canvas bounds, resource owners and target device.

## Instructions

1. Trace scene attachment, asynchronous load, camera projection and the render loop. Use visible canvas bounds for pointer mapping and distinguish CSS size from drawing buffer size.
2. Compare first load with resize, a touch cancellation and repeated teardown. Check animation loops, late loads and ownership of geometry, textures and shared materials.

## Examples

After rotation a tap misses a buoy. Recompute coordinates from the current canvas rectangle, update the camera projection and retest a corner and center.

## Validation

The subject keeps its intended proportions, taps hit the right object and repeated replay does not accumulate loops or unbounded GPU resources.

## Troubleshooting

If a disposed scene returns, trace pending loader callbacks and identify which scene owns the result before freeing shared assets.

## Limitations

Confirm APIs against the installed revision. Browser emulation cannot establish phone GPU performance.

## Handoff

For Web Game Specialist, prepare the canvas and projection comparison, touch trace, resource owners and teardown checks.
