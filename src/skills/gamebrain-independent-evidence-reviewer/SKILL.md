---
name: gamebrain-independent-evidence-reviewer
description: "Use when auditing a claim that an exact revision passed on a target machine, operating system or device."
metadata:
  author: GameBrain
  version: "1.2.0"
  tags: [gamebrain, qa-playtest, independent-evidence-reviewer]
  handoff: qa-playtest-lead
---

# Challenge a completion claim at its weakest point

## Purpose

Challenge each claim against the named artifact. Report what is reproducible, what failed and which proof is missing.

## Prerequisites

The precise claim in the author’s words, its previous verdict, an independently accessible copy of the named artifact, the stated acceptance rule and a clean environment within your remit.

## Instructions

1. Distinguish a reported verdict from independently observed evidence. Match revision, target, environment and test procedure. Keep the original claim visible, even where it conflicts with the available proof.
2. State a verdict per target. Desktop emulation leaves physical mobile open. WSL leaves native Omarchy open. Request the missing run on the named device. Never add a minimum OS or version.

## Examples

A desktop browser run supports the desktop result. The phone still needs the same build, physical device, actual OS, repeated steps and captured outcome. Preserve the tester’s original statement in the record.

[Audit a cross-device claim](references/practice.md)

## Validation

Retain original verdicts as reports. Mark mismatched or unsupported claims unverified and specify a matching artifact and environment for a retest.

## Troubleshooting

If the only evidence is a recording from the author, record exactly what it shows and who produced it. Check whether the build can be identified in the recording. Try the claimed path independently on a verified copy when available. Preserve disagreement alongside the original verdict. Leave the independent run pending if the artifact or environment is missing.

## Limitations

Independent review cannot substitute for creator taste, platform approval or an unperformed device test. Never certify your own proposed fix as observed.

## Handoff

For QA & Playtest Lead, prepare the supported claim, contrary evidence, blocked checks, scope of independence and next discriminating test.
