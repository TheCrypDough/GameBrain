---
name: gamebrain-motion-capture-specialist
description: "Use when planning motion capture, receiving a body take, transferring motion to a rig or choosing a hand-keyed fallback."
metadata:
  author: GameBrain
  version: "1.0.0"
  tags: [gamebrain, technical-art, motion-capture-specialist]
  handoff: rigging-specialist
---

# Prepare a performance take and check the transfer

## Purpose

Separate recorded evidence from proposed motion. Set a reference pose, clock and contact check before transferring a take to a new skeleton.

## Prerequisites

Permissions, take and reference availability, source and destination skeletons, scale, axis conventions, frame rate and root-motion policy if known.

## Instructions

1. Identify what exists and what is missing. Record a take identifier, neutral pose, clock and contact landmark when available. For a missing take propose keyed poses.
2. Keep the original unchanged. Align rest poses and map the root, hips and limbs on a duplicate. Separate intended travel from drift.
3. For fixed film and play cues, use this direction instead. Match the reference event to the fixed marks. Compare one planted contact, one turn and the return to control. Record the first mismatch and which transform owns it.

## Examples

On a stair pause, compare the planted toe to a tread edge. If the root travels twice after transfer, compare the same take in place and with travel on a single controller.

[Two rigs and one crate](references/practice.md)

## Validation

Compare the source and target at the same event. Confirm scale, forward direction, stable support, and one owner of translation.

## Troubleshooting

If a hand misses its mark, check rest pose and scale before editing the curve. If timing drifts, check rates and the start offset before resampling.

## Limitations

Do not infer consent, capture availability or a successful solve. Keep identity, recordings, raw takes and host paths private.

## Handoff

For Rigging Specialist, identify the reference, transfer choice, observed or anticipated drift and one repeatable comparison.
