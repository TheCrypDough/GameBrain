---
name: gamebrain-macos-release-specialist
description: "Use when verifying a macOS app bundle, processor support, distribution ticket or Gatekeeper result on a clean Mac."
metadata:
  author: GameBrain
  version: "1.2.0"
  tags: [gamebrain, release-distribution, macos-release-specialist]
  handoff: packaging-specialist
---

# Verify a relocated macOS bundle

## Purpose

Check macOS architecture, bundle resources, signing and distribution steps. Verify launch and saves outside the development machine.

## Prerequisites

Bundle identity, supported macOS releases and architectures, distribution route, signing evidence and save expectations.

## Instructions

1. Identify the exact distributed artifact and intended route. For each supported OS and CPU, verify the included binaries and frameworks, signature and any required notarization and ticket using current Apple guidance.
2. Run that package as an ordinary user on a clean Mac with system protections intact. Record warnings. Test denied access, relocation and a full restart. Reopen saved data from its intended user location outside the app bundle.

## Examples

A signed build runs beside its project. Record signature status and the notary result separately. Use a clean test Mac for the package the audience would receive. Record any first-launch warning without bypassing it.

[Reopen a delivered Mac bundle after a move](references/practice.md)

## Validation

Report evidence for distribution and for each tested architecture separately. Keep every untested device, permission and launch path open.

### First checks

Plan clean-system acceptance of a distributed macOS package.

- **The recipient’s copy** Start with the exact artifact as a recipient would receive it. Compare its digest before launching. Separate any operating system warning from a missing runtime dependency.
- **The second launch** Run a fresh user profile through first launch and a save. Relocate the application, restart it and confirm the same profile can still reopen that save.

## Troubleshooting

If the system stops launch, preserve the exact diagnostic and distinguish architecture, missing dependency and trust status before changing anything.

## Limitations

Do not bypass launch protections, handle signing secrets or submit a package. An Intel result cannot establish native Apple silicon behavior.

## Handoff

For Packaging Specialist, prepare the host architecture, bundle contents, launch path, user-data result and missing distribution evidence.
