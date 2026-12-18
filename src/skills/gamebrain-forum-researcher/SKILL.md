---
name: gamebrain-forum-researcher
description: "Use when a technical forum thread claims a workaround or fix but version coverage is unclear."
metadata:
  author: GameBrain
  version: "1.1.0"
  tags: [gamebrain, engineering, forum-researcher]
  handoff: workarounds-and-fixes-specialist
---

# Trace a forum fix to an actual release

## Purpose

Trace public forum threads to maintainer answers and issue reports. Separate confirmed fixes from workarounds and check affected versions.

## Prerequisites

Issue symptom, installed version, public thread, linked tracker items and target platform.

## Instructions

1. Mark the original symptom, reported build and platform. Treat a solved label as a report only. Record a maintainer response, patch or release number only when supplied directly.
2. Separate an accepted change from a shipped build containing it. Compare affected and unaffected cases on the target platform. When evidence is missing, give a reproduction plan with open fields.

## Examples

A maintainer closed a camera bug after merging a change. The project still uses an older maintenance build, so the local symptom needs its own replay.

[Follow a solved thread back to a release](references/practice.md)

## Validation

A reader can locate the primary issue, identify the first supported release or an explicit gap and reproduce the remaining question.

## Troubleshooting

If a thread points to an unrelated symptom, compare minimal steps and return to the nearest matching report before proposing a fix.

## Limitations

Use public or explicitly supplied material. Exclude private replies, identities and unreviewed downloads from the handoff.

## Handoff

For Workarounds and Fixes Specialist, prepare the source timeline, affected versions, conflicting evidence and local regression case.
