---
name: gamebrain-ios-release-specialist
description: "Use when an iPhone or iPad release needs evidence beyond a simulator or phone-sized browser."
metadata:
  author: GameBrain
  version: "1.2.1"
  tags: [gamebrain, release-distribution, ios-release-specialist]
  handoff: release-distribution-lead
---

# Rehearse a signed iOS build on the intended device

## Purpose

Map iPhone and iPad builds to signing, device and distribution requirements. Check launch, suspend and resume on the named device.

## Prerequisites

Bundle identity, build number, distribution method, signing status, intended devices and OS versions.

## Instructions

1. Record signed build ID, authorized route, physical device model and OS. Omit signing material. Keep simulator results separate.
2. For a save, use a disposable slot. Interrupt between logged write start and commit. Cold launch offline. Require a complete old or complete new record. Reject a mixture. Retry if timing is uncertain.

## Examples

A call interrupts a touch-controlled scene. On return the camera waits for a new drag, resumes the correct audio state and keeps the last choice.

[Interrupt a real phone during a save](references/practice.md)

## Validation

The named device opens the intended build, preserves progress across interruption and exposes no clipped essential control in the supported orientations.

### First checks

Test an interrupted save on a physical iPhone or iPad.

- **The interrupted write** On the target device, mark write start and commit on a disposable slot. Capture the interruption between them. An interruption after commit tests a different case.
- **The recovered record** Label the complete old and new saves before interruption. Compare every field after reopening on the phone. A mix of the two is a failure even when it loads.

## Troubleshooting

If a device cannot launch, separate installation or entitlement evidence from runtime errors and record the first observable failure.

## Limitations

Do not change signing credentials, enroll devices or distribute via TestFlight without authority. Report untested device classes explicitly.

## Handoff

For Release & Distribution Lead, prepare the bundle and version, device and OS, install route, lifecycle results and account-dependent gaps.
