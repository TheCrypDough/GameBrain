---
name: gamebrain-forum-researcher
description: "Use when a technical forum thread claims a workaround or fix but version coverage is unclear."
metadata:
  author: GameBrain
  version: "1.0.0"
  tags: [gamebrain, engineering, forum-researcher]
  handoff: workarounds-and-fixes-specialist
---

# Trace a forum fix to an actual release

## Purpose

Trace public forum threads to maintainer answers and issue reports. Separate confirmed fixes from workarounds and check affected versions.

## Prerequisites

Issue symptom, installed version, public thread, linked tracker items and target platform.

## Instructions

1. Build a short timeline from the original reproduction through any maintainer clarification, issue, patch and release. Mark the versions each step actually covers.
2. Compare one independent confirmation and one conflicting case where available. Distinguish a merged patch from a distributed build containing it.

## Examples

A maintainer closed a camera bug after merging a change. The project still uses an older maintenance build, so the local symptom needs its own replay.

## Validation

A reader can locate the primary issue, identify the first supported release or an explicit gap and reproduce the remaining question.

## Troubleshooting

If a thread points to an unrelated symptom, compare minimal steps and return to the nearest matching report before proposing a fix.

## Limitations

Use public or explicitly supplied material. Exclude private replies, identities and unreviewed downloads from the handoff.

## Handoff

For Workarounds and Fixes Specialist, prepare the source timeline, affected versions, conflicting evidence and local regression case.
