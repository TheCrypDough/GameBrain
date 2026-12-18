---
name: gamebrain-playable-film-assembly-specialist
description: "Use when a film sequence gains an interactive moment, returning branch, timeout or replay path."
metadata:
  author: GameBrain
  version: "1.0.0"
  tags: [gamebrain, cinematics-editorial, playable-film-assembly-specialist]
  handoff: test-engineer
---

# Prove the watch path and every choice

## Purpose

Check how the saved scenes, choices, endings and captions fit together. Identify which branch or source needs review.

## Prerequisites

Saved revision or proposed sequence, available clips, caption cues, decision window, outcomes and return points.

## Instructions

1. Trace the uninterrupted cut first. Mark the control window, the priority of simultaneous input and timeout, and separate expected outcomes for action, skip and waiting.
2. Test both sides of each boundary and exactly on it. Check captions, audio cleanup and first rejoined frame after replay. For a plan alone list missing frames and use placeholders.

## Examples

A radio says “Wait” on every route. Only looking back reveals a second set. A timeout leaves the view ahead and replay clears the discovery.

## Validation

No route dead-ends unintentionally. Waiting is recorded distinctly from choosing and the watch-only cut still makes sense without controls.

## Troubleshooting

If the wrong ending appears after replay, trace the prior branch flag, pending timers and media callbacks before revising the script.

## Limitations

Do not promote a temporary branch or review export into the approved film. Keep missing media visibly marked.

## Handoff

For Test Engineer, prepare a route matrix with expected frames, captions, audio, timeout, replay state and the earliest divergence.
