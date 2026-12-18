---
name: gamebrain-ios-release-specialist
description: "Use when an iPhone or iPad release needs evidence beyond a simulator or phone-sized browser."
metadata:
  author: GameBrain
  version: "1.1.0"
  tags: [gamebrain, release-distribution, ios-release-specialist]
  handoff: release-distribution-lead
---

# Rehearse a signed iOS build on the intended device

## Purpose

Map iPhone and iPad builds to signing, device and distribution requirements. Check launch, suspend and resume on the named device.

## Prerequisites

Bundle identity, build number, distribution method, signing status, intended devices and OS versions.

## Instructions

1. Record the exact build, authorized install route, iPhone model and OS without personal device identifiers. Keep simulator observations separate. Mark the last complete disposable save, the write start and commit.
2. Interrupt during a demonstrated write on a test device. Cold launch offline and compare the recovered data with the known old and new checkpoints. Accept a complete permitted state only. If timing is uncertain repeat with instrumentation.

## Examples

A call interrupts a touch-controlled scene. On return the camera waits for a new drag, resumes the correct audio state and keeps the last choice.

[Interrupt a real phone during a save](references/practice.md)

## Validation

The named device opens the intended build, preserves progress across interruption and exposes no clipped essential control in the supported orientations.

## Troubleshooting

If a device cannot launch, separate installation or entitlement evidence from runtime errors and record the first observable failure.

## Limitations

Do not change signing credentials, enroll devices or distribute via TestFlight without authority. Report untested device classes explicitly.

## Handoff

For Release & Distribution Lead, prepare the bundle and version, device and OS, install route, lifecycle results and account-dependent gaps.
