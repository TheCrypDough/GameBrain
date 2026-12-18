---
name: gamebrain-animator
description: "Use when a motion lacks weight, slips on a planted contact or fails to read in the cut."
metadata:
  author: GameBrain
  version: "1.1.0"
  tags: [gamebrain, technical-art, animator]
  handoff: rigging-specialist
---

# Block weight and contact before smoothing

## Purpose

Block key poses and spacing. Check contacts, weight transfer, arcs and motion continuity at playback speed.

## Prerequisites

Action intent, frame rate, shot length, contact surfaces and available character controls.

## Instructions

1. Mark support and contact in each requested pose. For a lift, use preparation, weight transfer and the settled hold. Trace the load through the body to the planted contacts.
2. Track both feet and the load in world space. Check for motion during each supposed plant before attributing a slide to either side. Compare stepped playback with real speed.
3. For fixed film and play cues, use this direction instead. Start from one held pose with readable weight. Add a single gesture from that pose. Describe the actor’s movement alone.

## Examples

A courier lifts a suitcase. The shoulder drops before the bag leaves the floor and the free foot steps only after the weight shifts.

[Put weight into a handoff](references/practice.md)

## Validation

The contact stays fixed while loaded, the center of mass travels plausibly and the action reads across the edit without a pop.

## Troubleshooting

When a pose floats, compare the frame spacing on approach and release before adding secondary movement.

## Limitations

Preserve the approved timing and character proportions. A viewport pose alone cannot validate engine root motion.

## Handoff

For Rigging Specialist, prepare the contact frames, arc problem, world-space drift and any control that prevents the intended pose.
