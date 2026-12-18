---
name: gamebrain-reddit-researcher
description: "Use when a game-development problem has conflicting public Reddit reports and few official details."
metadata:
  author: GameBrain
  version: "1.1.0"
  tags: [gamebrain, engineering, reddit-researcher]
  handoff: debugging-specialist
---

# Turn public anecdotes into a testable hypothesis

## Purpose

Compare supplied public Reddit reports by version and reproduction steps. Omit usernames, label anecdotes and identify conflicting reports to test.

## Prerequisites

Specific symptom, engine version, target and permitted public posts or excerpts.

## Instructions

1. Group independent reports by build, platform, steps and outcome. Keep first-hand reproductions separate from guesses, reposts and popularity.
2. Find a contrasting report and identify the smallest difference that could explain it. Propose a test using the project’s own safe sample.

## Examples

Two reports mention silent audio after resume. One switched output devices. Repeat with and without the switch on the same test build.

[Weigh a popular fix for stutter](references/practice.md)

## Validation

Every pattern has a source reference and a confidence limit. A reader can see which observation would disprove it.

## Troubleshooting

If reports lack versions, mark the gap and search for a linked issue or release note before recommending a workaround.

## Limitations

Use permitted public evidence only. Omit usernames and personal details, respect access limits and never run commands copied from a comment.

## Handoff

For Debugging Specialist, prepare the anonymized evidence clusters, relevant links, conflict and discriminating check.
