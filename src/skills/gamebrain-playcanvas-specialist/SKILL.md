---
name: gamebrain-playcanvas-specialist
description: "Use when a PlayCanvas entity or script works in editor launch but fails in the delivered web scene."
metadata:
  author: GameBrain
  version: "1.0.0"
  tags: [gamebrain, engineering, playcanvas-specialist]
  handoff: web-game-specialist
---

# Check entity activation in a PlayCanvas build

## Purpose

Check entity hierarchy, component lifecycle and asset loading. Compare editor launch with the published build.

## Prerequisites

Engine version, scene hierarchy, script attributes, asset references, load route and build revision.

## Instructions

1. Trace parent activation, script initialization, asset readiness and the first update that consumes the resource. Mark references supplied only by the editor.
2. Compare a fresh private build load with a cached visit, disable and re-enable the entity and leave the scene during a delayed load.

## Examples

A material arrives after a sign was disabled. Check whether the callback still belongs to the current entity before applying the texture.

## Validation

The first visible frame and later reactivation show the intended asset once. No obsolete callback mutates the next scene.

## Troubleshooting

If editor launch hides the failure, compare the actual build manifest, asset identifiers and relative URLs with a cold load.

## Limitations

Do not publish a build or change remote project settings to reproduce a local issue.

## Handoff

For Web Game Specialist, prepare the entity path, first missing resource, activation sequence and private-build reproduction.
