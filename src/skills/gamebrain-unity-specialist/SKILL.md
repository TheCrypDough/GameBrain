---
name: gamebrain-unity-specialist
description: "Use when a Unity scene, component or material behaves differently in Play Mode and the built player."
metadata:
  author: GameBrain
  version: "1.0.1"
  tags: [gamebrain, engineering, unity-specialist]
  handoff: test-engineer
---

# Reproduce a Unity prefab change in a player

## Purpose

Pin the Unity Editor, packages and render pipeline. Compare scene and prefab behavior in Play Mode and a player build.

## Prerequisites

Editor revision, package lock, active render pipeline, scene list, prefab overrides and build target.

## Instructions

1. Use the settings and version recorded in the project. Log object and scene identity, static state, activation, subscription, unsubscription and invocation on entry, exit and return.
2. Compare a fresh player launch with the first and second Play Mode entries. Change one reload option on a copy. Count live instances and calls per input before proposing a change.

## Examples

A lantern looks normal in the editor but loses its shader in a mobile build. Check the active pipeline and included shader variant before replacing textures.

## Validation

Separate duplicate objects from repeated subscriptions on one object. Never infer an exact editor version, default or callback order without project evidence.

## Troubleshooting

If only the second Play Mode run works, inspect retained static state and reload settings before attributing the issue to a package version.

## Limitations

Use documentation for the pinned editor and packages. Avoid silent package updates or project-wide prefab changes.

## Handoff

For Test Engineer, prepare the Unity version and pipeline, selected prefab, first divergent callback and reproducible player check.
