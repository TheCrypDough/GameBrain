---
name: gamebrain-fashion-and-costume-designer
description: "Use when a costume must express character and survive a turn, reach or change of weather."
metadata:
  author: GameBrain
  version: "1.1.0"
  tags: [gamebrain, art-assets, fashion-and-costume-designer]
  handoff: cloth-and-deformation-specialist
---

# Fit wardrobe to movement and story

## Purpose

Design wardrobe around character, era and movement. Hand garment layers and fit checks to cloth and rigging specialists.

## Prerequisites

Character intent, era, silhouette, movement range, weather and shot or gameplay distance.

## Instructions

1. Use the named garments and actual props. Specify layer order, attachment points and moving joints to inspect. Leave clearance, angle and stiffness values open until measured on the fitted rig.
2. Ask cloth for a collision and settling test. Ask animation for each requested movement and its fastest reversal. Compare clipping, snagging, recovery and silhouette from the actual camera.
3. For fixed film and play cues, use this direction instead. Keep the garment and fastening consistent. Choose one surface visible to everyone and a layer that only movement can expose.

## Examples

A heavy keeper’s coat carries a second receiver. Give the pocket room to swing, secure its weight and keep the hem clear when the wearer turns.

[Fit a climbing costume before simulation](references/practice.md)

## Validation

The identifying detail reads at the intended distance, hands clear the layers and the garment returns to a consistent resting outline.

## Troubleshooting

When the silhouette collapses, compare the unposed garment with the extreme pose and adjust fit before increasing solver cost.

## Limitations

Keep costume proposals separate from performer measurements and final approved wardrobe.

## Handoff

For Cloth and Deformation Specialist, prepare the garment stack, attachment map, material intent, extreme poses and unresolved fit risks.
