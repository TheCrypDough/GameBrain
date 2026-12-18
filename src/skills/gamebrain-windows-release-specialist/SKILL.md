---
name: gamebrain-windows-release-specialist
description: "Use when a Windows package needs a clean launch, runtime dependency or save-path diagnosis."
metadata:
  author: GameBrain
  version: "1.0.1"
  tags: [gamebrain, release-distribution, windows-release-specialist]
  handoff: packaging-specialist
---

# Check a Windows game outside the editor

## Purpose

Check Windows architecture, runtime dependencies, packaging and save paths. Verify a fresh launch without the editor.

## Prerequisites

Package digest, CPU architecture, Windows build, runtime dependencies, launch entry and expected local data root.

## Instructions

1. Map the executable to its packaged libraries, assets and working directory. Use an isolated standard-user profile without the editor or development tools on the path.
2. Compare the same version and action as a regular user and in the reported working case. Record the resolved writable location, first failed operation and error before assigning a cause. Verify a new save survives relaunch.

## Examples

A local build reads sound from the source tree. Launch the extracted copy from another working directory and identify the first missing relative dependency.

## Validation

The intended executable opens without developer paths or elevated rights, retains progress in the documented user location and reports missing runtimes clearly.

## Troubleshooting

If it exits immediately, compare architecture and the first missing runtime or asset with the manifest before proposing an installer change.

## Limitations

Do not modify system-wide runtimes, protection settings or owner save files to claim a pass. Keep signing evidence separate.

## Handoff

For Packaging Specialist, prepare the Windows build and architecture, entry point, dependency trace, save location check and clean-launch findings.
