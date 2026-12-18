---
name: gamebrain-android-release-specialist
description: "Use when an Android app must launch on target hardware and be packaged for the intended distribution route."
metadata:
  author: GameBrain
  version: "1.1.0"
  tags: [gamebrain, release-distribution, android-release-specialist]
  handoff: release-distribution-lead
---

# Check Android delivery and lifecycle separately

## Purpose

Distinguish APK installation from app bundle delivery. Check ABI, signing, permissions and cold start on hardware.

## Prerequisites

Package name, version code, signing evidence, supported architectures, API range, artifact type and test hardware.

## Instructions

1. Record the installed release package and variant, device model and OS. Use the same test profile and output route for a debug comparison. Ask only for minimal redacted evidence related to the symptom.
2. Trace cold start, background, return and process recreation. For playback compare audio focus, player state, volume and route at each boundary. Leave microphone access out of output-only testing. Verify the first action and saved progress.

## Examples

A local APK loads the first level. Verify the intended split set also includes its native library and large level data before claiming bundle readiness.

[Trace missing sound on return](references/practice.md)

## Validation

The actual installed variant is identified, launch and saved progress survive the tested lifecycle and submission status remains separately evidenced.

## Troubleshooting

If a device fails early, inspect architecture, split delivery and the first startup error before adding permissions or changing minimum support.

## Limitations

Do not sign, upload or replace an owner installation from a test plan. A local APK run cannot establish store acceptance.

## Handoff

For Release & Distribution Lead, prepare the artifact type, build identity, device architecture, delivery evidence, lifecycle results and remaining store checks.
