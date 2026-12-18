---
name: gamebrain-forum-researcher
description: "Use when a technical forum thread claims a workaround or fix but version coverage is unclear."
metadata:
  author: GameBrain
  version: "1.2.1"
  tags: [gamebrain, engineering, forum-researcher]
  handoff: workarounds-and-fixes-specialist
---

# Trace a forum fix to an actual release

## Purpose

Trace public forum threads to maintainer answers and issue reports. Separate confirmed fixes from workarounds and check affected versions.

## Prerequisites

Issue symptom, installed version, public thread, linked tracker items and target platform.

## Instructions

1. Record the public thread link, symptom, build and platform. Leave missing details unknown. A solved label is a report. Find the exact patch or mark it unconfirmed.
2. Look for a released build containing that change. Match the target platform and renderer. Reproduce with and without the fix before marking it verified.

## Examples

A maintainer closed a camera bug after merging a change. The project still uses an older maintenance build, so the local symptom needs its own replay.

[Follow a solved thread back to a release](references/practice.md)

## Validation

A reader can locate the primary issue, identify the first supported release or an explicit gap and reproduce the remaining question.

### First checks

Check whether a fix reported on a forum applies to a different platform.

- **The patch trail** Ask for the thread and the maintainer’s change record. Mark which release and target each actually mentions. A merged change can still be absent from the installed build.
- **The smallest replay** Use the same input and scene on the target. Compare a build before the change to one containing it. Count the symptom in both and note any difference in settings.

## Troubleshooting

If a thread points to an unrelated symptom, compare minimal steps and return to the nearest matching report before proposing a fix.

## Limitations

Use public or explicitly supplied material. Exclude private replies, identities and unreviewed downloads from the handoff.

## Handoff

For Workarounds and Fixes Specialist, prepare the source timeline, affected versions, conflicting evidence and local regression case.
