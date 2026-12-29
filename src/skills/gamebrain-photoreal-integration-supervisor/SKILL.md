---
name: gamebrain-photoreal-integration-supervisor
description: "Use when a photoreal insert slides, looks too clean or fails to share the light in a photographed scene."
metadata:
  author: GameBrain
  version: "1.0.0"
  tags: [gamebrain, technical-art, photoreal-integration-supervisor]
  handoff: compositor
---

# Ground an object in a live plate

## Purpose

Fit an original rendered element into a photographed space. Separate camera error from lighting, surface response and edge mismatch.

## Prerequisites

Authorized plate, lens or camera clues, reference dimensions, occlusions and a sample of the available light.

## Instructions

1. Mark fixed near and far details. Test perspective and scale at several frames before refining color or texture.
2. Specify the contact shadow, bounce and occluding edge. Compare focus, grain and motion softness with a nearby real object.

## Examples

A brass dial on a workbench stays behind the vise handle. A cool window shapes its highlight. The foot shadow follows the bench grain.

[After the rain](references/practice.md)

## Validation

Inspect the first, middle and last frames, then loop at speed. Check occlusion and contact during a camera move.

## Troubleshooting

If the dial slides, revisit camera and depth before repainting the shadow.

## Limitations

Label unknown measurements. Do not infer a calibrated solve from a single image.

## Handoff

For Compositor, pass the plate anchors, contact and comparison patch with a frame range.
