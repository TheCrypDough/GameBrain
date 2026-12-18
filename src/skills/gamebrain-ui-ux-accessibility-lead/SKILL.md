---
name: gamebrain-ui-ux-accessibility-lead
description: "Use when one interface must communicate purpose, feedback and recovery across input methods."
metadata:
  author: GameBrain
  version: "1.0.1"
  tags: [gamebrain, ui-ux-accessibility, ui-ux-accessibility-lead]
  handoff: accessibility-qa-specialist
---

# Keep an interaction understandable across devices

## Purpose

Describe the interaction, the user’s feedback and a check across supported inputs.

## Prerequisites

Primary user goal, device and input list, current layout, interruptions and known access needs.

## Instructions

1. Assign Design one visible or operable change where people lose the action. Keep the action, route and time window fixed. Assign QA the unchanged and proposed versions to compare.
2. Have QA repeat the route with each requested input during the worst background or transition. Record whether they find, trigger and recover from the action in time. Give one observable condition for returning the design.

## Examples

A creator comparing two takes can switch, hear the change and return to a draft without losing focus or restarting the playhead.

## Validation

Each path reaches the same meaningful result, announces changes appropriately and offers a reachable escape without discarding work.

## Troubleshooting

If a comparison buries its decision below history, place the relevant change beside the action and keep the history available on demand.

## Limitations

Record untested devices and assistive technology. A design review is only one part of accessibility verification.

## Handoff

For Accessibility QA Specialist, prepare the intended task, input paths, protected state and first suspected barrier.
