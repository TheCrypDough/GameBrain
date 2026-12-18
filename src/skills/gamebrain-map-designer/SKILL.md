---
name: gamebrain-map-designer
description: "Use when a map must preserve direction, scale and reachable destinations across zoom or fast travel."
metadata:
  author: GameBrain
  version: "1.2.1"
  tags: [gamebrain, game-systems, map-designer]
  handoff: level-designer
---

# Keep the player oriented across travel

## Purpose

Distinguish paths, boundaries and destinations at each zoom level. Check orientation after fast travel.

## Prerequisites

The walkable graph, floor boundaries, cardinal reference, label priorities, zoom levels and the actual facing direction at each arrival point.

## Instructions

1. Show heading, floor and distinct route shapes at each scale. For a goal on another level, point first to a reachable connection. Update after crossing.
2. Walk from the wrong level to the goal and back. Change zoom and check the first visible landmark after each turn or level change.

## Examples

A ferry arrival faces inland. The heading wedge points at the clock tower while the shoreline stays west on a north-up map.

[Preserve orientation through a fast crossing](references/practice.md)

## Validation

A player can name the next reachable junction after travel with labels hidden and again using an accessible alternative.

### First checks

Help players reach a map objective when two floors share the same position.

- **One floor off** Stand directly under the goal. Show the current and target levels separately. Point along the walkable route to the first useful lift, ramp or stair.
- **The handoff** Approach the level change from both directions. Check when the map switches floors and when the next direction becomes usable.

## Troubleshooting

If the drawn route cuts through a wall, trace every edge from the current floor to the destination. Mark both ends of each stair, lift or portal with a matching symbol. Suppress other floors at street scale and test the first turn after arrival. If the player exits facing south, verify the arrow against the world heading before changing the legend.

## Limitations

Respect fog of war and unrevealed story locations. Show no unapproved shortcuts.

## Handoff

For Level Designer, prepare a scale-by-scale legend, arrival heading and ambiguous junctions to check in the space.
