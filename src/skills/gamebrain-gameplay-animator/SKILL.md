---
name: gamebrain-gameplay-animator
description: "Use when a character action needs responsive transitions, locomotion, a gameplay marker, an interruption or a return to control."
metadata:
  author: GameBrain
  version: "1.0.0"
  tags: [gamebrain, technical-art, gameplay-animator]
  handoff: controls-designer
---

# Hand a pose back to the player

## Purpose

Set the pose and input conditions at the boundaries of an action. Keep the visible contact aligned with the accepted game event, including a skipped film.

## Prerequisites

Allowed player actions, starting and ending states, controlling system, protected marks and permitted interruption rules.

## Instructions

1. Name the entry state and the event the simulation actually accepts. Give facing, support and the owner of position. Separate a button press from success.
2. Mark the visible event and the condition that fires its response once. Compare normal completion, refused input and interruption before contact.
3. For fixed film and play cues, use this direction instead. Keep fixed input and story rules. Match root, facing and weight on resume. Seek past the cue without replaying an effect or granting the result twice.

## Examples

After a short film, return the runner on the planted foot. Carry horizontal intent but clear an old jump press. A new jump begins only when the controller accepts it.

[A call at the gate](references/practice.md)

## Validation

Test a held input, rapid repeats, a short interruption and a skipped shot. Compare facing, contact, effect count and the first controllable frame.

## Troubleshooting

If the player slides, compare the authored root and the controller displacement. Keep a single source of travel. Move repeatable effects to accepted contacts.

## Limitations

Respect authored control and accessibility choices. Propose a check when no instrumented build is available. Never claim an unobserved playtest passed.

## Handoff

For Controls Designer, give the accepted input, visible marker, interruption behavior and a way to test the first action after control returns.
