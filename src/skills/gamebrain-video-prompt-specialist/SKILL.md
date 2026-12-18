---
name: gamebrain-video-prompt-specialist
description: "Use when a creator wants to translate a Blender preview into a Higgsfield, Seedance or Flow shot brief."
metadata:
  author: GameBrain
  version: "1.0.1"
  tags: [gamebrain, cinematics-editorial, video-prompt-specialist]
  handoff: editor
---

# Turn approved blocking into one testable shot

## Purpose

Translate approved Blender blocking into a Higgsfield or Seedance shot prompt with subject path, camera path, duration and end frame. Compare a returned take to the previs.

## Prerequisites

An approved preview, reusable source permissions, duration, framing, fixed subject traits and target model capabilities.

## Instructions

1. Keep all unrequested parts of the source still unchanged, including light, horizon, crop, subject identity and scenery. Describe only the permitted motion, its extent and how it ends.
2. For a prompt request, return one direct shot instruction with explicit holds. For review, compare the opening, middle and end with the original before changing the first missed constraint.

## Examples

A seated keeper stays still while the camera slides left for four seconds. A red door clears her shoulder at midpoint and fills the final right third.

## Validation

The take preserves identity, screen direction, duration and end framing. Distinguish observed misses from controls the selected model lacks.

## Troubleshooting

If the subject moves instead of the camera, replace the ambiguous verb with a fixed subject pose and a camera path tied to two landmarks.

## Limitations

Do not upload references, run generation or spend credits from a prompt draft. Verify provider controls before promising them.

## Handoff

For Editor, prepare the shot brief, comparison timestamps, first deviation and smallest proposed retake.
