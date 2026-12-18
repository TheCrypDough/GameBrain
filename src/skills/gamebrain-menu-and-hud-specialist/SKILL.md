---
name: gamebrain-menu-and-hud-specialist
description: "Use when a HUD or menu competes with action, clips at the edge or loses focus on return."
metadata:
  author: GameBrain
  version: "1.1.1"
  tags: [gamebrain, ui-ux-accessibility, menu-and-hud-specialist]
  handoff: controls-designer
---

# Protect play while opening a menu

## Purpose

Organize menus and heads-up information by urgency. Check safe areas, focus return and interruption during play.

## Prerequisites

Urgent game states, screen and safe area, supported controls, pause rules and return destination.

## Instructions

1. Protect the full time-limited captions at the selected size. Move or defer a lower-priority hint or objective. Let the player open its full wording without stealing focus. Keep urgent actions reachable.
2. Test the longest translation at maximum type size on the smallest supported screen during motion. Trigger both messages together. Check safe edges, urgent controls and where focus goes after closing details.

## Examples

Opening inventory during a held move ends the move. Cancel returns to the prior item and the closing press never activates the game underneath.

[Resolve a crowded lower corner](references/practice.md)

## Validation

Fail the layout if a caption is hidden, shortened or reduced, an urgent action vanishes, or closing a panel sends a stray game input.

## Troubleshooting

If a portrait layout still overlaps, move optional text to a separate panel or queue it until the subtitle clears. Repeat with two long messages back to back.

## Limitations

Do not assume every online menu pauses play. Declare what continues and protect time-sensitive information.

## Handoff

For Controls Designer, prepare the HUD priorities, focus order, pause behavior and a close-during-input test.
