---
name: gamebrain-godot-specialist
description: "Use when a Godot scene, resource or signal changes behavior between editor play and an export."
metadata:
  author: GameBrain
  version: "1.0.0"
  tags: [gamebrain, engineering, godot-specialist]
  handoff: test-engineer
---

# Verify a Godot scene after export

## Purpose

Follow a scene, its nodes and signals through import and export. Check GDScript or .NET behavior against the matching export templates.

## Prerequisites

Godot version and language, main scene, export preset, matching templates, project settings and target.

## Instructions

1. Trace the scene tree, resource paths, node ownership and signal connections. Check case sensitivity and the lifetime of shared autoload state against the project version.
2. Run the same input from the configured main scene and a fresh private export when available. Re-enter the scene and count connections and state transitions.

## Examples

A bell rings twice after a restart. Compare the persistent bus connection count before exit and after the replacement scene becomes ready.

## Validation

The export starts from the intended scene, loads the resource and delivers exactly one signal per action after re-entry.

## Troubleshooting

If a resource loads only in the editor, inspect path spelling, import state and export inclusion before changing the script.

## Limitations

Check GDScript or .NET template support for the actual target. An editor playthrough alone cannot qualify the export.

## Handoff

For Test Engineer, prepare the engine and template versions, scene path, signal trace and clean-export result.
