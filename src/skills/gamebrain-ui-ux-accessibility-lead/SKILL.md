---
name: gamebrain-ui-ux-accessibility-lead
description: "Use when assigning the same interaction to design and accessibility testing across touch, keyboard, controller or assistive input."
metadata:
  author: GameBrain
  version: "1.1.0"
  tags: [gamebrain, ui-ux-accessibility, ui-ux-accessibility-lead]
  handoff: accessibility-qa-specialist
---

# Keep an interaction understandable across devices

## Purpose

Describe the interaction, the user’s feedback and a check across supported inputs.

## Prerequisites

Primary user goal, device and input list, current layout, interruptions and known access needs.

## Instructions

1. Assign Design an operable control and persistent contrasting backing at the hardest transition. Keep the action, time window and alternative input routes available. State who checks each change.
2. Give QA a timed replay on the brightest and darkest frames with every requested input. Record discovery, activation and recovery. Return the design if anyone loses the action before the window closes.

## Examples

For a skip control over a white fade, give Design a solid backing and a persistent focus mark. Ask QA to invoke it at peak brightness by touch and controller, then cancel and verify the original playhead.

[Run a one-minute fade test](references/practice.md)

## Validation

Each path reaches the same meaningful result, announces changes appropriately and offers a reachable escape without discarding work.

## Troubleshooting

If a comparison buries its decision below history, place the relevant change beside the action and keep the history available on demand.

## Limitations

Record untested devices and assistive technology. A design review is only one part of accessibility verification.

## Handoff

For Accessibility QA Specialist, prepare the intended task, input paths, protected state and first suspected barrier.
