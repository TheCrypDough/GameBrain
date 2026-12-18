---
name: gamebrain-city-generation-specialist
description: "Use when a city needs coherent streets, buildings and streaming across imported or procedural boundaries."
metadata:
  author: GameBrain
  version: "1.2.1"
  tags: [gamebrain, environment-simulation, city-generation-specialist]
  handoff: level-designer
---

# Generate a connected and editable city block

## Purpose

Plan editable city blocks and streets from licensed or procedural sources. Distinguish measured building heights from estimated ones and check connectivity, scale and runtime streaming.

## Prerequisites

Permitted footprints and roads, terrain heights, common projection, units, street hierarchy and movement modes.

## Instructions

1. Trace from a legal entry to each doorway or drop-off. Sweep the actual vehicle footprint through turns and check clearance and grades. Trace the pedestrian route separately.
2. Flag the first blocked segment, retest the repair and reload adjacent tiles in both orders. Distinguish surveyed, inferred and fictional heights.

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
