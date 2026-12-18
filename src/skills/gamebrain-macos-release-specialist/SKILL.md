---
name: gamebrain-macos-release-specialist
description: "Use when verifying a macOS app bundle, processor support, distribution ticket or Gatekeeper result on a clean Mac."
metadata:
  author: GameBrain
  version: "1.1.0"
  tags: [gamebrain, release-distribution, macos-release-specialist]
  handoff: packaging-specialist
---

# Verify a relocated macOS bundle

## Purpose

Check macOS architecture, bundle resources, signing and distribution steps. Verify launch and saves outside the development machine.

## Prerequisites

Bundle identity, supported macOS releases and architectures, distribution route, signing evidence and save expectations.

## Instructions

1. Record the distribution route and exact delivered bundle. Check signing separately from the notary result and ticket, where applicable. Consult current Apple guidance. Verify the processor, frameworks and resource paths.
2. Plan a standard-user first launch on a clean Mac. Record system warnings. Test relocation, a denied permission and progress after restart. Keep unperformed hardware checks open.

## Examples

A signed build runs beside its project. Record signature status and the notary result separately. Use a clean test Mac for the package the audience would receive. Record any first-launch warning without bypassing it.

[Reopen a delivered Mac bundle after a move](references/practice.md)

## Validation

The tested bundle launches from the new location, retains user data outside the app and has separate evidence for its distribution status.

## Troubleshooting

If the system stops launch, preserve the exact diagnostic and distinguish architecture, missing dependency and trust status before changing anything.

## Limitations

Do not bypass launch protections, handle signing secrets or submit a package. An Intel result cannot establish native Apple silicon behavior.

## Handoff

For Packaging Specialist, prepare the host architecture, bundle contents, launch path, user-data result and missing distribution evidence.
