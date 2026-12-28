---
name: gamebrain-localization-specialist
description: "Use for localizing dialogue, subtitles, game interfaces, store text and in-context language checks."
metadata:
  author: GameBrain
  version: "1.0.0"
  tags: [gamebrain, release-distribution, localization-specialist]
  handoff: accessibility-specialist
---

# Preserve meaning and timing across locales

## Purpose

Prepare context-aware strings, terminology and timing checks across languages, scripts and delivery formats.

## Prerequisites

Source text, speaker or interaction context, target locales, placeholders, space constraints and cue times.

## Instructions

1. Separate fixed names, variables and speaker intent. Preserve formatting tokens and give translators the action or relationship an isolated phrase cannot show.
2. Test text expansion, plural forms, bidirectional layout and subtitle timing in context. Compare the final rendered action with the meaning of the original.
3. For fixed film and play cues, use this direction instead. Keep the timed line separate from the interactive prompt so a translated caption cannot reveal a choice too early.

## Examples

A single label says left. The translator needs to know whether it marks a direction, remaining lives or a departed speaker.

[Protect a reveal in subtitles](references/practice.md)

## Validation

Every token survives, the correct action is identifiable and cue boundaries preserve the intended reveal in each reviewed locale.

## Troubleshooting

For a clipped phrase, check line breaking, fallback glyphs and reserved control space before shortening the meaning.

## Limitations

Mark languages awaiting fluent review. Pseudolocalization can expose layout issues but cannot establish meaning.

## Handoff

For Accessibility Specialist, send the long strings, script direction, focus order and timed captions needing a display check.
