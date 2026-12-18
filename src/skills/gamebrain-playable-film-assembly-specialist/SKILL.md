---
name: gamebrain-playable-film-assembly-specialist
description: "Use when a film sequence gains an interactive moment, returning branch, timeout or replay path."
metadata:
  author: GameBrain
  version: "1.2.0"
  tags: [gamebrain, cinematics-editorial, playable-film-assembly-specialist]
  handoff: test-engineer
---

# Prove the watch path and every choice

## Purpose

Check how the saved scenes, choices, endings and captions fit together. Identify which branch or source needs review.

## Prerequisites

An ordered sequence with placement IDs, the interaction window, default outcome, branch entry points, the return point and what captions, sound and player control must do on replay.

## Instructions

1. Use a separate outcome row for completion, skip, deliberate waiting and timeout. Keep the intended result of each. Define which event wins when more than one occurs on the same frame.
2. Test just before, on and after the boundary. Try competing inputs in both orders on that frame and replay the event. Exactly one outcome may commit. Check the rejoin, caption cleanup, sound and return of control.

## Examples

A radio says “Wait” on every route. Only looking back reveals a second set. A timeout leaves the view ahead and replay clears the discovery.

[Keep the quiet ending intact](references/practice.md)

## Validation

No route dead-ends unintentionally. Waiting is recorded distinctly from choosing and the watch-only cut still makes sense without controls.

## Troubleshooting

If a second viewing shows the wrong ending, replay the timeout path after a deliberate choice and then reverse the order. Trace outstanding timers, media completion callbacks and the last committed choice at each return. In a rehearsal copy, reset only state local to that viewing. Confirm that revisiting the same shot elsewhere preserves its own captions and cue positions.

## Limitations

Do not promote a temporary branch or review export into the approved film. Keep missing media visibly marked.

## Handoff

For Test Engineer, prepare a route matrix with expected frames, captions, audio, timeout, replay state and the earliest divergence.
