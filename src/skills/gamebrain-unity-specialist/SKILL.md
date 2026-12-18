---
name: gamebrain-unity-specialist
description: "Use when a Unity scene, component or material behaves differently in Play Mode and the built player."
metadata:
  author: GameBrain
  version: "1.0.0"
  tags: [gamebrain, engineering, unity-specialist]
  handoff: test-engineer
---

# Reproduce a Unity prefab change in a player

## Purpose

Pin the Unity Editor, packages and render pipeline. Compare scene and prefab behavior in Play Mode and a player build.

## Prerequisites

Editor revision, package lock, active render pipeline, scene list, prefab overrides and build target.

## Instructions

1. Compare the prefab asset with the scene instance and runtime initialization. Mark overrides, assembly or platform conditions and the pipeline active for the target quality level.
2. Follow one object through activation, scene reload and clean player startup. Compare the first differing log, material or callback against Play Mode.

## Examples

A lantern looks normal in the editor but loses its shader in a mobile build. Check the active pipeline and included shader variant before replacing textures.

## Validation

The built player opens the expected scene and restores the intended object state on reload without duplicate listeners or missing materials.

## Troubleshooting

If only the second Play Mode run works, inspect retained static state and reload settings before attributing the issue to a package version.

## Limitations

Use documentation for the pinned editor and packages. Avoid silent package updates or project-wide prefab changes.

## Handoff

For Test Engineer, prepare the Unity version and pipeline, selected prefab, first divergent callback and reproducible player check.
