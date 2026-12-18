---
name: gamebrain-ui-ux-accessibility-lead
description: "Use when assigning the same interaction to design and accessibility testing across touch, keyboard, controller or assistive input."
metadata:
  author: GameBrain
  version: "1.2.1"
  tags: [gamebrain, ui-ux-accessibility, ui-ux-accessibility-lead]
  handoff: accessibility-qa-specialist
---

# Keep an interaction understandable across devices

## Purpose

Describe the interaction, the user’s feedback and a check across supported inputs.

## Prerequisites

The decision a user must make, design mockups, required input modes, smallest supported viewport, expected focus return and any selections or draft text that must survive a layout change.

## Instructions

1. Design owns visibility and operation. Keep a contrasting backing through the hardest transition. Preserve the full action window and every input path.
2. Give QA a timed replay at peak brightness and darkest frame. Test each requested input separately. Can a newcomer find, activate and recover before the action expires?

## Examples

For a skip control over a white fade, give Design a solid backing and a persistent focus mark. Ask QA to invoke it at peak brightness by touch and controller, then cancel and verify the original playhead.

[Run a one-minute fade test](references/practice.md)

## Validation

Each path reaches the same meaningful result, announces changes appropriately and offers a reachable escape without discarding work.

### First checks

Test a visible hint through a fade with touch and controller input.

- **The hardest frame** Stop on the frame where the background most closely matches the hint. Compare a contrasting backing there, then replay at full speed to check the opportunity to act.
- **The last usable moment** Try each input near the end of the window. Can the player finish the action once and recover control in the expected place?

## Troubleshooting

When a decision falls below a long history, sketch a narrow layout with the changed fact beside the action and a separate control for the full history. Assign the designer a reading order and the accessibility tester a traversal order. Have both open and dismiss history midway through a draft. Compare visible focus, retained draft and the control reached next.

## Limitations

Record untested devices and assistive technology. A design review is only one part of accessibility verification.

## Handoff

For Accessibility QA Specialist, prepare the intended task, input paths, protected state and first suspected barrier.
