---
name: gamebrain-character-modeler
description: "Use for sculpting a character, translating turnarounds to 3D and preparing deformation-friendly facial or body topology."
metadata:
  author: GameBrain
  version: "1.0.0"
  tags: [gamebrain, art-assets, character-modeler]
  handoff: rigging-specialist
---

# Protect expression in a production mesh

## Purpose

Turn approved proportions into a character mesh that preserves expression, silhouette and articulation at delivery distance.

## Prerequisites

Approved turnarounds, scale, expression range, closest camera and rig constraints.

## Instructions

1. Set proportion landmarks across front, side and three-quarter views. Allocate geometry first to silhouettes, eyelids, mouth corners and joints.
2. Test one extreme expression and a joint bend before adding microdetail. Keep lip volume, lid contact and costume clearances visible.
3. For fixed film and play cues, use this direction instead. Check both the film close-up and gameplay distance against the same neutral proportions.

## Examples

A grin looks convincing from the front. In profile the mouth corners cut into the cheek because the loops end too close to the crease.

[Model the smallest readable smile](references/practice.md)

## Validation

Neutral and extreme poses retain volume and the same recognizable proportions from all approved angles.

## Troubleshooting

When an expression collapses, compare the neutral cage and the deformed edge flow before adding a corrective shape.

## Limitations

A topology proposal cannot confirm deformation in an untested rig or engine import.

## Handoff

For Rigging Specialist, provide the landmark sheet, neutral mesh assumptions and expression or bend cases that expose loss of volume.
