---
name: gamebrain-playability-specialist
description: "Use when measuring whether someone can discover an optional move or recover from a wrong turn without a hint."
metadata:
  author: GameBrain
  version: "1.2.0"
  tags: [gamebrain, qa-playtest, playability-specialist]
  handoff: gameplay-designer
---

# Observe the first unaided attempt

## Purpose

Check what a new player understands, attempts and can recover from. Separate automated checks from observed play.

## Prerequisites

A goal phrased without the solution, a recruit who has never seen the feature, the untouched starting state, device and a way to mark the first unprompted attempt.

## Instructions

1. Propose a first-run observation sheet. Leave all results blank until a person tries it. Give an outcome to seek without naming the optional input. Record actual motion, first attempt and recovery.
2. Ask what seemed possible after the run. Separate discovering an option from executing or preferring it. Follow with an unaided retry and a distinct hinted trial. Never supply a hypothetical participant quote as evidence.

## Examples

Offer a visitor the controls and the goal “Reach the ferry”. Mark the first junction, actual path and requests for help. At the end ask what routes seemed open. Compare an unprompted retry with a separate hinted attempt.

[Find out why an optional path goes unused](references/practice.md)

## Validation

The notes preserve the player’s actual route and whether recovery was independent. Automated input confirms mechanics only.

## Troubleshooting

If the observer gave a hint, separate that session from unaided discovery. With a fresh participant, read only the goal and remain silent through the first detour. Mark where they stopped, what they tried next and whether they recovered alone. Ask them to describe what they thought would happen. Keep a successful prompted retry out of the discovery count.

## Limitations

Do not invent participants or conclusions. A single success cannot establish broad playability.

## Handoff

For Gameplay Designer, prepare the cue, unaided behavior, retry, player explanation and first actionable point of confusion.
