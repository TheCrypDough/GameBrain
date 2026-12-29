---
name: gamebrain-survival-game-specialist
description: "Use when balancing a survival game, crafting under pressure, or recovering from an empty inventory."
metadata:
  author: GameBrain
  version: "1.0.0"
  tags: [gamebrain, game-systems, survival-game-specialist]
  handoff: crafting-designer
---

# Make a shortage a decision the player can read

## Purpose

Balance gathering, exposure and shelter over a playable day. Give the player a warning, a meaningful trade and a recovery route after a loss.

## Prerequisites

Initial inventory, time unit, pressure source, recovery actions, safe state and save behavior.

## Instructions

1. Set the initial stock, the unit of time and a warning before each loss. Specify whether a cost is instant, periodic or conditional. State the pause rule.
2. Compare spending now with saving for shelter. Count a missed pickup. Trace a return from the lowest viable stock. Resume near a loss and preserve the next due event without charging twice.

## Examples

A fictional ice glider loses one heat pip per leg outside. A spare battery can light a beacon or warm the cabin. A windbreak offers a slower route back without consuming either.

[A lamp in a glass valley](references/practice.md)

## Validation

Count pressure and supplies at departure, the warning, the trade and return. Reopen a save just before the warning. Compare the next loss and the recovery path.

## Troubleshooting

If a lost tool is required to craft itself, add a fallback that starts from empty hands and costs time or safety.

## Limitations

Describe fictional game resources and proposed values. Do not present a simulation as advice for surviving real conditions.

## Handoff

For Crafting Designer, give the initial stock, first shortage, cost of a recovery recipe and the fallback when a required item is missing.
