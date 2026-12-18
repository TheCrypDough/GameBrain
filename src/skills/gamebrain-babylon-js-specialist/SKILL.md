---
name: gamebrain-babylon-js-specialist
description: "Use when a Babylon.js scene switch leaves a stale camera, duplicate glTF content or growing memory."
metadata:
  author: GameBrain
  version: "1.0.0"
  tags: [gamebrain, engineering, babylon-js-specialist]
  handoff: performance-qa-specialist
---

# Keep Babylon.js assets with the right scene

## Purpose

Review scene ownership, cameras and glTF assets. Test loading, rendering and disposal after a scene switch.

## Prerequisites

Engine and loader versions, active camera, scene owners, glTF dependencies and switching sequence.

## Instructions

1. Trace engine, scene, camera controls, render callback and imported asset container. Mark who can attach, reuse or dispose each resource.
2. Switch scenes before and after loading finishes. Revisit the first scene and compare active meshes, camera input, observers and live resource counts.

## Examples

A delayed boat import completes after leaving the harbor. Keep its result out of the new scene and release resources owned only by the abandoned load.

## Validation

The active scene alone responds to input, content appears exactly once and repeated visits stabilize without breaking shared textures.

## Troubleshooting

If objects appear twice, compare automatic attachment with explicit container insertion and count render-loop registrations.

## Limitations

Check the loader APIs against the pinned Babylon.js version. Preserve resources still owned by another scene.

## Handoff

For Performance QA Specialist, prepare the ownership map, two load orders, expected active counts and suspected retained resource.
