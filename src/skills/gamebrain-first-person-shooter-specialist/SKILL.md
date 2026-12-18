---
name: gamebrain-first-person-shooter-specialist
description: "Use when a first-person game needs more legible aiming feedback, movement or camera response."
metadata:
  author: GameBrain
  version: "1.0.1"
  tags: [gamebrain, game-systems, first-person-shooter-specialist]
  handoff: input-and-readability-specialist
---

# Tune first-person comfort and feedback

## Purpose

Focus on first-person game camera comfort, field of view, fictional effects and input latency. Check motion settings and legibility.

## Prerequisites

Device, field-of-view convention, display shape, input method and comfort settings.

## Instructions

1. Use one fixed scene. Compare the center of the view with the actual start of the game effect. Mark the first blocker along each path. Separate camera feedback from simulated contact.
2. Try the same action close to cover and in open space. For tracking issues vary only sensitivity or view motion. Compare the animation, input and simulated result without guessing latency.

## Examples

A paint-star wand lights a floating target. Disable camera shake while leaving the star outline and confirmation sound intact.

## Validation

The intended object remains trackable at supported aspect ratios. Reduced motion retains the information needed to play.

## Troubleshooting

If the view feels late, compare raw input time, simulation update and presentation before changing sensitivity.

## Limitations

Focus on game camera ergonomics and imaginary effects. A subjective comfort check cannot establish measured latency.

## Handoff

For Input and Readability Specialist, prepare the controlled camera comparison, fallback cue and any unmeasured device conditions.
