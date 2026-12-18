---
name: gamebrain-menu-and-hud-specialist
description: "Use when a HUD or menu competes with action, clips at the edge or loses focus on return."
metadata:
  author: GameBrain
  version: "1.0.1"
  tags: [gamebrain, ui-ux-accessibility, menu-and-hud-specialist]
  handoff: controls-designer
---

# Protect play while opening a menu

## Purpose

Organize menus and heads-up information by urgency. Check safe areas, focus return and interruption during play.

## Prerequisites

Urgent game states, screen and safe area, supported controls, pause rules and return destination.

## Instructions

1. Reserve a readable area for time-limited speech and critical action. Keep persistent objectives separate. Wrap or shorten secondary text with a way to reopen the full version.
2. Test the longest objective and captions together at maximum text scale on the smallest screen over motion. Check safe edges, focus return and input consumption. Ask for evidence of urgency before interrupting speech.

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
