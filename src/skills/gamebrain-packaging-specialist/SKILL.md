---
name: gamebrain-packaging-specialist
description: "Use when checking an unpacked game or film archive for missing dependencies or private files. Do not use for store submission."
metadata:
  author: GameBrain
  version: "1.1.0"
  tags: [gamebrain, release-distribution, packaging-specialist]
  handoff: independent-evidence-reviewer
---

# Verify the package from a clean unpack

## Purpose

Create a manifest with entry point, dependencies and hashes. Check a clean unpack and identify files to exclude.

## Prerequisites

Approved inputs, destination, expected entry point, dependency list, permitted source files and recovery copy.

## Instructions

1. Use an explicit inclusion list. Record relative path, size, content digest, dependency and license notice for required items. Flag secrets, absolute paths and personal notes for exclusion.
2. Start a clean unpack away from the build machine. Trace the first failed file or library resolution and compare the requested path with the actual manifest, including case. Test a single corrected dependency and repeat on a second clean unpack.

## Examples

A playable film launches from its archive but finds captions only in the editor workspace. Add the approved caption track and verify its relative reference.

[Locate an asset outside the archive](references/practice.md)

## Validation

The unpacked contents match the manifest, required assets open independently and no credentials, private paths or unapproved source files are present.

## Troubleshooting

If the unpack works only beside the project, trace the first undeclared dependency and rebuild a separate candidate before rerunning the check.

## Limitations

Do not replace the known-good archive, alter signing material or distribute a candidate during verification.

## Handoff

For Independent Evidence Reviewer, prepare the package digest, entry point, dependency and exclusions list, clean-open result and unresolved portability risks.
