---
name: gamebrain-ios-release-specialist
description: "Use when an iPhone or iPad release needs evidence beyond a simulator or phone-sized browser."
metadata:
  author: GameBrain
  version: "1.0.0"
  tags: [gamebrain, release-distribution, ios-release-specialist]
  handoff: release-distribution-lead
---

# Rehearse a signed iOS build on the intended device

## Purpose

Map iPhone and iPad builds to signing, device and distribution requirements. Check launch, suspend and resume on the named device.

## Prerequisites

Bundle identity, build number, distribution method, signing status, intended devices and OS versions.

## Instructions

1. Identify the binary and authorized installation route. Mark signing, entitlements, capabilities and device-only checks separately from simulator observations.
2. Trace cold launch, permission denial, safe areas, touch cancellation, audio interruption, suspension, return and relaunch with saved progress on each available device.

## Examples

A call interrupts a touch-controlled scene. On return the camera waits for a new drag, resumes the correct audio state and keeps the last choice.

## Validation

The named device opens the intended build, preserves progress across interruption and exposes no clipped essential control in the supported orientations.

## Troubleshooting

If a device cannot launch, separate installation or entitlement evidence from runtime errors and record the first observable failure.

## Limitations

Do not change signing credentials, enroll devices or distribute via TestFlight without authority. Report untested device classes explicitly.

## Handoff

For Release & Distribution Lead, prepare the bundle and version, device and OS, install route, lifecycle results and account-dependent gaps.
