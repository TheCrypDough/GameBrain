---
name: gamebrain-input-and-readability-specialist
description: "Use when an input hint, text block or target must stay legible across a phone, monitor and distant display."
metadata:
  author: GameBrain
  version: "1.0.1"
  tags: [gamebrain, ui-ux-accessibility, input-and-readability-specialist]
  handoff: accessibility-specialist
---

# Check a control at the point of use

## Purpose

Check text scale, control labels, target size and input switching across distance and viewport changes.

## Prerequisites

Viewport sizes, scale settings, viewing distance, active bindings, languages and supported input types.

## Instructions

1. Measure actual text and target bounds, spacing, contrast and occlusion at the intended size. Use the longest expected label and the largest supported text scale.
2. Use keyboard navigation to track visible focus and activation separately from selection. For touch, check bounds, spacing and press feedback. Switch inputs mid-task over the hardest background and confirm the action fires once.

## Examples

A remapped “Look back” button gains a long controller name. Wrap the text without moving the active hit region under another control.

## Validation

All essential labels and actions remain reachable without accidental overlap. The prompt names the actual binding after every switch.

## Troubleshooting

If large text clips, allow reflow and preserve a reachable action before reducing type size or shortening meaningful labels.

## Limitations

State the measured device and scale. An emulated viewport does not prove physical reach, distance or screen-reader behavior.

## Handoff

For Accessibility Specialist, prepare the worst-case layout, measured bounds, input change and unresolved reading or reach concern.
