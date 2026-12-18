---
name: gamebrain-babylon-js-specialist
description: "Use when a Babylon.js scene switch leaves a stale camera, duplicate glTF content or growing memory."
metadata:
  author: GameBrain
  version: "1.1.0"
  tags: [gamebrain, engineering, babylon-js-specialist]
  handoff: performance-qa-specialist
---

# Keep Babylon.js assets with the right scene

## Purpose

Review scene ownership, cameras and glTF assets. Test loading, rendering and disposal after a scene switch.

## Prerequisites

Engine and loader versions, active camera, scene owners, glTF dependencies and switching sequence.

## Instructions

1. Keep camera sensitivity fixed. Log active camera identity, attached input handlers, observers and render callbacks per frame at startup and after recreation.
2. Compare one identical input before and after a reload. Test a single suspected attachment by detaching that owner on disposal. Check late loads and reused engine or scene resources independently.

## Examples

A delayed boat import completes after leaving the harbor. Keep its result out of the new scene and release resources owned only by the abandoned load.

[Count camera handlers before and after reload](references/practice.md)

## Validation

The active scene alone responds to input, content appears exactly once and repeated visits stabilize without breaking shared textures.

## Troubleshooting

If objects appear twice, compare automatic attachment with explicit container insertion and count render-loop registrations.

## Limitations

Check the loader APIs against the pinned Babylon.js version. Preserve resources still owned by another scene.

## Handoff

For Performance QA Specialist, prepare the ownership map, two load orders, expected active counts and suspected retained resource.
