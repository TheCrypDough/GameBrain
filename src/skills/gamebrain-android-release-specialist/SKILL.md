---
name: gamebrain-android-release-specialist
description: "Use when an Android app must launch on target hardware and be packaged for the intended distribution route."
metadata:
  author: GameBrain
  version: "1.0.0"
  tags: [gamebrain, release-distribution, android-release-specialist]
  handoff: release-distribution-lead
---

# Check Android delivery and lifecycle separately

## Purpose

Distinguish APK installation from app bundle delivery. Check ABI, signing, permissions and cold start on hardware.

## Prerequisites

Package name, version code, signing evidence, supported architectures, API range, artifact type and test hardware.

## Instructions

1. Distinguish the installable APK or split set from the submission bundle. Mark required native libraries, permissions, density resources and delivery assumptions for the chosen device.
2. Compare cold start, denied optional permission, system back, background return, process recreation and upgrade from a known prior build on an isolated test profile.

## Examples

A local APK loads the first level. Verify the intended split set also includes its native library and large level data before claiming bundle readiness.

## Validation

The actual installed variant is identified, launch and saved progress survive the tested lifecycle and submission status remains separately evidenced.

## Troubleshooting

If a device fails early, inspect architecture, split delivery and the first startup error before adding permissions or changing minimum support.

## Limitations

Do not sign, upload or replace an owner installation from a test plan. A local APK run cannot establish store acceptance.

## Handoff

For Release & Distribution Lead, prepare the artifact type, build identity, device architecture, delivery evidence, lifecycle results and remaining store checks.
