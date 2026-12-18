---
name: gamebrain-input-and-readability-specialist
description: "Use when an input hint, text block or target must stay legible across a phone, monitor and distant display."
metadata:
  author: GameBrain
  version: "1.1.0"
  tags: [gamebrain, ui-ux-accessibility, input-and-readability-specialist]
  handoff: accessibility-specialist
---

# Check a control at the point of use

## Purpose

Check text scale, control labels, target size and input switching across distance and viewport changes.

## Prerequisites

Viewport sizes, scale settings, viewing distance, active bindings, languages and supported input types.

## Instructions

1. Use the same control and states on the easiest and hardest backgrounds. Measure actual target bounds, spacing, occlusion and contrast at maximum text size. Leave missing device measurements open.
2. Trace keyboard focus separately from selection through one activation. Check touch bounds and press feedback without hover. Switch inputs mid-task and confirm the indicator remains visible and the action fires once.

## Examples

A remapped “Look back” button gains a long controller name. Wrap the text without moving the active hit region under another control.

[Find focus in a whiteout](references/practice.md)

## Validation

All essential labels and actions remain reachable without accidental overlap. The prompt names the actual binding after every switch.

## Troubleshooting

If large text clips, allow reflow and preserve a reachable action before reducing type size or shortening meaningful labels.

## Limitations

State the measured device and scale. An emulated viewport does not prove physical reach, distance or screen-reader behavior.

## Handoff

For Accessibility Specialist, prepare the worst-case layout, measured bounds, input change and unresolved reading or reach concern.
