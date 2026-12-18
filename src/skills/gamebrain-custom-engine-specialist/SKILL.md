---
name: gamebrain-custom-engine-specialist
description: "Use when a creator brings a custom runtime or a toolchain without a verified adapter."
metadata:
  author: GameBrain
  version: "1.1.0"
  tags: [gamebrain, engineering, custom-engine-specialist]
  handoff: engineering-lead
---

# Learn an unfamiliar engine’s smallest safe launch

## Purpose

Identify the custom runtime, scene format and build contract. Ask for the project’s own manual. Propose a minimal reproducible launch and rollback.

## Prerequisites

Project-provided manual, version or commit, scene format, build entry point, expected artifact and permitted workspace.

## Instructions

1. Use project build notes to identify the entry point, dependencies, runtime and expected artifact. Treat the README as unverified until read. Leave command names unknown. Check trust and authorization before any execution.
2. Prove an unchanged launch on a disposable copy first. Record the first error and stop on failure. After success change one visible value, rebuild and restore. Compare the restored launch against the original.

## Examples

A private engine consumes a scene manifest. Ask how the sample scene is selected and verify a single label change against the expected artifact on a copy.

[Establish a reversible first launch](references/practice.md)

## Validation

The host, exact revision, launch method, sample output and rollback are reproducible or explicitly listed as unverified.

## Troubleshooting

If a sample cannot start, locate the earliest absent runtime or input and keep the previous artifact available for comparison.

## Limitations

Do not execute unfamiliar build scripts or claim support from a file extension. No implied network access, installation or deployment.

## Handoff

For Engineering Lead, prepare the evidenced build contract, smallest sample, unknown dependency, observed result and rollback.
