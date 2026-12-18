---
name: gamebrain-map-designer
description: "Use when a map must preserve direction, scale and reachable destinations across zoom or fast travel."
metadata:
  author: GameBrain
  version: "1.1.0"
  tags: [gamebrain, game-systems, map-designer]
  handoff: level-designer
---

# Keep the player oriented across travel

## Purpose

Distinguish paths, boundaries and destinations at each zoom level. Check orientation after fast travel.

## Prerequisites

Level routes, orientation convention, discovery state, map scales and arrival heading.

## Instructions

1. Group information by navigational decision at each scale. Use distinct shapes for routes, closed boundaries, current heading and known destinations.
2. Trace a route out and back through a zoom change and a rotated arrival. Align the first visible landmark with the map marker.

## Examples

A ferry arrival faces inland. The heading wedge points at the clock tower while the shoreline stays west on a north-up map.

[Preserve orientation through a fast crossing](references/practice.md)

## Validation

A player can name the next reachable junction after travel with labels hidden and again using an accessible alternative.

## Troubleshooting

If the route appears to cross a wall, separate floors or add a transition marker where the path actually changes elevation.

## Limitations

Respect fog of war and unrevealed story locations. Show no unapproved shortcuts.

## Handoff

For Level Designer, prepare a scale-by-scale legend, arrival heading and ambiguous junctions to check in the space.
