---
name: gamebrain-video-prompt-specialist
description: "Use when drafting a constrained motion prompt from an approved still or animatic for Higgsfield, Seedance or Flow."
metadata:
  author: GameBrain
  version: "1.1.0"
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

Hold the original crop, horizon, light and all objects still. Let only the loose corner of the paper lift once, curl toward the window and settle back into its original fold. Keep the camera locked throughout.

[Separate a camera instruction from an action](references/practice.md)

## Validation

The take preserves identity, screen direction, duration and end framing. Distinguish observed misses from controls the selected model lacks.

## Troubleshooting

If the subject moves instead of the camera, replace the ambiguous verb with a fixed subject pose and a camera path tied to two landmarks.

## Limitations

Do not upload references, run generation or spend credits from a prompt draft. Verify provider controls before promising them.

## Handoff

For Editor, prepare the shot brief, comparison timestamps, first deviation and smallest proposed retake.
