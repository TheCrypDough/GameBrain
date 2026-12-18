---
name: gamebrain-blender-camera-and-shots-specialist
description: "Use when a Blender camera shot needs stable framing before final art or video generation."
metadata:
  author: GameBrain
  version: "1.0.1"
  tags: [gamebrain, cinematics-editorial, blender-camera-and-shots-specialist]
  handoff: video-prompt-specialist
---

# Prove a camera move with proxy geometry

## Purpose

Block a camera path in Blender with simple geometry, lens and timing. Check a low-cost preview against first and last framing before proposing generation.

## Prerequisites

Approved panel, subject dimensions, sensor and lens assumptions, frame rate, aspect ratio and time range.

## Instructions

1. Lock the brief’s duration, lens and stationary subjects. Use sideways camera translation for a parallax reveal. Rotating a camera in place cannot expose a surface hidden behind an edge.
2. Test the smallest useful translation on simple shapes. Compare opening, midpoint and end at the stated duration. Identify the edge hiding the target and the exact moment it clears. Measure travel on the proxy.
3. For fixed film and play cues, use this direction instead. Choose a shared point of view and a second composition that uncovers one detail. Hold lens, subject and set scale constant.

## Examples

Move sideways past a window frame to reveal the empty chair. Keep the lens fixed so the changing overlap comes from camera travel.

## Validation

The move respects the requested duration, intentional occlusion and end composition. Unwanted clipping is different from a planned reveal.

## Troubleshooting

If a reveal misses, compare sensor fit, foreground spacing and travel distance before changing the lens.

## Limitations

A description is a proposed setup. Only a rendered preview or inspected scene can establish the actual framing.

## Handoff

For Video Prompt Specialist, prepare the approved start and end views, lens assumptions, camera and subject paths, duration and protected landmarks.
