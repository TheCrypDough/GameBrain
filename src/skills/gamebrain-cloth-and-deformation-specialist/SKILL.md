---
name: gamebrain-cloth-and-deformation-specialist
description: "Use when a moving garment clips, stretches or settles incorrectly and may need an offline cloth bake."
metadata:
  author: GameBrain
  version: "1.0.0"
  tags: [gamebrain, environment-simulation, cloth-and-deformation-specialist]
  handoff: animator
---

# Check a garment through contact and recovery

## Purpose

Choose a garment mesh, material, collider animation and quality check. Consider NeDO for baking cloth or soft-body motion and verify fit, contact, stretch and timing.

## Prerequisites

Garment layers, rest mesh scale, material intent, anchors, animated colliders, frame rate and motion range.

## Instructions

1. Mark seams, attachments and collision clearances. Compare rest length against the same measured edges during a reach, reversal and return to rest.
2. Evaluate a small baseline bake before a NeDO alternative. Match units, frame range and collider timing, then inspect penetration, stretch, jitter and recovery.
3. For fixed film and play cues, use this direction instead. Anchor one fabric contact in the shared view. Let a free edge reveal motion without sliding through the body or another layer.

## Examples

A coat hem catches the thigh on a turn. Compare the same frames with corrected inner clearance and one changed solver setting.

## Validation

Contact begins on the expected frame, anchors hold, layers stay ordered and the exported motion replays without a jump at the first or last sample.

## Troubleshooting

If a failure follows a cached pose, confirm the collider revision and cache range before generating a separate comparison bake.

## Limitations

Do not assume a research solver is installed, approved for this asset or fast enough for real-time use. Keep source meshes intact.

## Handoff

For Animator, prepare the bake range, attachment map, contact failure frames, measured stretch and best comparison.
