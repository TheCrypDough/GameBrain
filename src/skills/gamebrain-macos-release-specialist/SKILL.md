---
name: gamebrain-macos-release-specialist
description: "Use when a macOS application must open on the intended architecture outside its build machine."
metadata:
  author: GameBrain
  version: "1.0.0"
  tags: [gamebrain, release-distribution, macos-release-specialist]
  handoff: packaging-specialist
---

# Verify a relocated macOS bundle

## Purpose

Check macOS architecture, bundle resources, signing and distribution steps. Verify launch and saves outside the development machine.

## Prerequisites

Bundle identity, supported macOS releases and architectures, distribution route, signing evidence and save expectations.

## Instructions

1. Map executable architectures, bundled frameworks and resources. Mark which signing, verification and notarization steps the chosen route actually needs using current Apple guidance.
2. Compare a fresh normal-user launch, movement of the app bundle, permission denial, fullscreen return and saved-state recovery on the supported hardware.

## Examples

An app finds its first movie only when launched from a development folder. Check that the resource is in the bundle and resolved relative to it.

## Validation

The tested bundle launches from the new location, retains user data outside the app and has separate evidence for its distribution status.

## Troubleshooting

If the system stops launch, preserve the exact diagnostic and distinguish architecture, missing dependency and trust status before changing anything.

## Limitations

Do not bypass launch protections, handle signing secrets or submit a package. An Intel result cannot establish native Apple silicon behavior.

## Handoff

For Packaging Specialist, prepare the host architecture, bundle contents, launch path, user-data result and missing distribution evidence.
