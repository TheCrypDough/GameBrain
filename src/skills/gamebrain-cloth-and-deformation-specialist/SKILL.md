---
name: gamebrain-cloth-and-deformation-specialist
description: "Use when clothing clips or stretches in motion and the fault could be skinning, simulation or collision."
metadata:
  author: GameBrain
  version: "1.3.0"
  tags: [gamebrain, environment-simulation, cloth-and-deformation-specialist]
  handoff: animator
---

# Check a garment through contact and recovery

## Purpose

Choose a garment mesh, material, collider animation and quality check. Consider NeDO for baking cloth or soft-body motion and verify fit, contact, stretch and timing.

## Prerequisites

Garment layers, rest mesh scale, material intent, anchors, animated colliders, frame rate and motion range.

## Instructions

1. Replay identical motion with cloth simulation off and on. Find the first bad frame. If the fault is present without simulation, inspect weights and attachments first. Otherwise check actual collider motion, scale and sampling.
2. Change one cause. Bake a short copy from before contact through release with settling time. Compare the same poses for clipping, gaps, jitter and stretch. Recheck recovery at normal speed before expanding.
3. For fixed film and play cues, use this direction instead. Anchor one fabric contact in the shared view. Let a free edge reveal motion without sliding through the body or another layer.

## Examples

A coat hem catches the thigh on a turn. Compare the same frames with corrected inner clearance and one changed solver setting.

[Separate cloth collision from animation timing](references/practice.md)

## Validation

Contact begins on the expected frame, anchors hold, layers stay ordered and the exported motion replays without a jump at the first or last sample.

### First checks

Isolate clothing clipping through the body during motion in a rig or simulation.

- **Missing contact** Scrub to the first overlap. Show the simulated surface and collision shapes. If the body has moved beyond its proxy, fix that alignment on a copy before spending the bake.
- **Between samples** If the shapes line up in each pose, check travel per solver step against collision distance. Try a tighter step on a short copy while keeping the garment and motion fixed.

## Troubleshooting

If a failure follows a cached pose, confirm the collider revision and cache range before generating a separate comparison bake.

## Limitations

Do not assume a research solver is installed, approved for this asset or fast enough for real-time use. Keep source meshes intact.

## Handoff

For Animator, prepare the bake range, attachment map, contact failure frames, measured stretch and best comparison.
