---
name: gamebrain-map-designer
description: "Use when a map must preserve direction, scale and reachable destinations across zoom or fast travel."
metadata:
  author: GameBrain
  version: "1.2.0"
  tags: [gamebrain, game-systems, map-designer]
  handoff: level-designer
---

# Keep the player oriented across travel

## Purpose

Distinguish paths, boundaries and destinations at each zoom level. Check orientation after fast travel.

## Prerequisites

The walkable graph, floor boundaries, cardinal reference, label priorities, zoom levels and the actual facing direction at each arrival point.

## Instructions

1. Group information by navigational decision at each scale. Use distinct shapes for routes, closed boundaries, current heading and known destinations.
2. Trace a route out and back through a zoom change and a rotated arrival. Align the first visible landmark with the map marker.

## Examples

A ferry arrival faces inland. The heading wedge points at the clock tower while the shoreline stays west on a north-up map.

[Preserve orientation through a fast crossing](references/practice.md)

## Validation

A player can name the next reachable junction after travel with labels hidden and again using an accessible alternative.

## Troubleshooting

If the drawn route cuts through a wall, trace every edge from the current floor to the destination. Mark both ends of each stair, lift or portal with a matching symbol. Suppress other floors at street scale and test the first turn after arrival. If the player exits facing south, verify the arrow against the world heading before changing the legend.

## Limitations

Respect fog of war and unrevealed story locations. Show no unapproved shortcuts.

## Handoff

For Level Designer, prepare a scale-by-scale legend, arrival heading and ambiguous junctions to check in the space.
