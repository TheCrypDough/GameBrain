---
name: gamebrain-cocos-creator-specialist
description: "Use when a Cocos Creator prefab activates twice or loses a bundled asset after moving between scenes."
metadata:
  author: GameBrain
  version: "1.0.1"
  tags: [gamebrain, engineering, cocos-creator-specialist]
  handoff: test-engineer
---

# Track a Cocos prefab through a scene change

## Purpose

Check component activation, prefabs and asset bundles. Reproduce node and input behavior after a scene change.

## Prerequisites

Creator version, build platform, prefab overrides, asset bundle, node hierarchy and input component.

## Instructions

1. Trace instantiation, activation, listener registration and asset completion against the node’s parent state. Mark the lifetime of persistent and scene-owned objects.
2. Use the same node ID through pool return and reuse. Count listeners, active animation events and actual calls at every activation. Compare with a new instance before proposing a cause.

## Examples

A ferry button is disabled during a transition. On return, one tap must reach the replacement node once even if a prior texture request finishes late.

## Validation

The target scene displays the correct prefab, responds once and retains only the resources still needed by active nodes.

## Troubleshooting

If input duplicates, pair registration with its matching removal and inspect which instance survived before modifying the bundle.

## Limitations

Use the matching Creator API and build profile. Keep shared asset release separate from node destruction.

## Handoff

For Test Engineer, prepare the node lifecycle, callback owners, asset timeline and leave-during-load result.
