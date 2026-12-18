---
name: gamebrain-playability-specialist
description: "Use when measuring whether someone can discover an optional move or recover from a wrong turn without a hint."
metadata:
  author: GameBrain
  version: "1.1.0"
  tags: [gamebrain, qa-playtest, playability-specialist]
  handoff: gameplay-designer
---

# Observe the first unaided attempt

## Purpose

Check what a new player understands, attempts and can recover from. Separate automated checks from observed play.

## Prerequisites

The first-time goal, current build, initial device state, available assistance and intended lesson.

## Instructions

1. Propose a first-run observation sheet. Leave all results blank until a person tries it. Give an outcome to seek without naming the optional input. Record actual motion, first attempt and recovery.
2. Ask what seemed possible after the run. Separate discovering an option from executing or preferring it. Follow with an unaided retry and a distinct hinted trial. Never supply a hypothetical participant quote as evidence.

## Examples

Offer a visitor the controls and the goal “Reach the ferry”. Mark the first junction, actual path and requests for help. At the end ask what routes seemed open. Compare an unprompted retry with a separate hinted attempt.

[Find out why an optional path goes unused](references/practice.md)

## Validation

The notes preserve the player’s actual route and whether recovery was independent. Automated input confirms mechanics only.

## Troubleshooting

If a leading prompt revealed the answer, discard that trial for discovery and use a neutral task with a new participant.

## Limitations

Do not invent participants or conclusions. A single success cannot establish broad playability.

## Handoff

For Gameplay Designer, prepare the cue, unaided behavior, retry, player explanation and first actionable point of confusion.
