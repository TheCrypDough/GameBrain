---
name: gamebrain-playcanvas-specialist
description: "Use when a PlayCanvas entity or script works in editor launch but fails in the delivered web scene."
metadata:
  author: GameBrain
  version: "1.1.0"
  tags: [gamebrain, engineering, playcanvas-specialist]
  handoff: web-game-specialist
---

# Check entity activation in a PlayCanvas build

## Purpose

Check entity hierarchy, component lifecycle and asset loading. Compare editor launch with the published build.

## Prerequisites

Engine version, scene hierarchy, script attributes, asset references, load route and build revision.

## Instructions

1. Compare the same revision in the editor and a clean published load. Trace entity activation, requested asset ID, resolved network response, asset readiness and the material slot used by the first draw.
2. Distinguish an absent request, a failed fetch and a loaded resource bound to the wrong slot. Repeat with cache and a delayed load across entity reactivation. Mark editor-only references before proposing a repair.

## Examples

A material arrives after a sign was disabled. Check whether the callback still belongs to the current entity before applying the texture.

[Compare a material in two builds](references/practice.md)

## Validation

The first visible frame and later reactivation show the intended asset once. No obsolete callback mutates the next scene.

## Troubleshooting

If editor launch hides the failure, compare the actual build manifest, asset identifiers and relative URLs with a cold load.

## Limitations

Do not publish a build or change remote project settings to reproduce a local issue.

## Handoff

For Web Game Specialist, prepare the entity path, first missing resource, activation sequence and private-build reproduction.
