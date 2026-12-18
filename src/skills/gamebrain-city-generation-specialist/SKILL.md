---
name: gamebrain-city-generation-specialist
description: "Use when a city needs coherent streets, buildings and streaming across imported or procedural boundaries."
metadata:
  author: GameBrain
  version: "1.1.0"
  tags: [gamebrain, environment-simulation, city-generation-specialist]
  handoff: level-designer
---

# Generate a connected and editable city block

## Purpose

Plan editable city blocks and streets from licensed or procedural sources. Distinguish measured building heights from estimated ones and check connectivity, scale and runtime streaming.

## Prerequisites

Permitted footprints and roads, terrain heights, common projection, units, street hierarchy and movement modes.

## Instructions

1. Build a connected street graph before filling parcels. Mark real crossings, bridges, entrances and dead ends. Label surveyed, inferred and invented heights separately.
2. Trace a pedestrian path and a supported vehicle route across a tile boundary. Stream adjacent blocks in both orders and inspect doors, terrain contact and duplicate geometry.

## Examples

An elevated line crosses a street without joining it. Keep the routes separate and connect them only at the station entrance.

[Keep a shop reachable after a rebuild](references/practice.md)

## Validation

Routes reach the intended destinations, building bases meet terrain and boundary reloads preserve stable object identities and connectivity.

## Troubleshooting

If navigation jumps between levels, check elevation, bridge tags and node merging before rebuilding the entire district.

## Limitations

Do not present inferred buildings as surveyed facts or assume map viewing rights permit editable extraction.

## Handoff

For Level Designer, prepare the block graph, playable entrances, elevation assumptions, source status and failed route checks.
