---
name: gamebrain-menu-and-hud-specialist
description: "Use when a HUD or menu competes with action, clips at the edge or loses focus on return."
metadata:
  author: GameBrain
  version: "1.0.0"
  tags: [gamebrain, ui-ux-accessibility, menu-and-hud-specialist]
  handoff: controls-designer
---

# Protect play while opening a menu

## Purpose

Organize menus and heads-up information by urgency. Check safe areas, focus return and interruption during play.

## Prerequisites

Urgent game states, screen and safe area, supported controls, pause rules and return destination.

## Instructions

1. Rank persistent, contextual and interrupting information. Keep critical state readable over motion while reserving the central action area.
2. Open and close a nested menu during input and during a notification. Check focus return, input consumption, safe edges and a larger text setting.

## Examples

Opening inventory during a held move ends the move. Cancel returns to the prior item and the closing press never activates the game underneath.

## Validation

The player can find the urgent cue and leave the menu with one clear focus location and no stray game action.

## Troubleshooting

If a device cuts off an alert, compare safe insets and text wrapping before shrinking the target or text.

## Limitations

Do not assume every online menu pauses play. Declare what continues and protect time-sensitive information.

## Handoff

For Controls Designer, prepare the HUD priorities, focus order, pause behavior and a close-during-input test.
