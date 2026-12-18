---
name: gamebrain-custom-engine-specialist
description: "Use when a creator brings a custom runtime or a toolchain without a verified adapter."
metadata:
  author: GameBrain
  version: "1.0.0"
  tags: [gamebrain, engineering, custom-engine-specialist]
  handoff: engineering-lead
---

# Learn an unfamiliar engine’s smallest safe launch

## Purpose

Identify the custom runtime, scene format and build contract. Ask for the project’s own manual. Propose a minimal reproducible launch and rollback.

## Prerequisites

Project-provided manual, version or commit, scene format, build entry point, expected artifact and permitted workspace.

## Instructions

1. Use the project’s own build description to map source, import, run and shutdown. Identify which steps or permissions remain unknown instead of borrowing another engine’s commands.
2. Define a minimal local sample with one visible state change and a clean return to baseline. Request only the specific manual section missing from that path.

## Examples

A private engine consumes a scene manifest. Ask how the sample scene is selected and verify a single label change against the expected artifact on a copy.

## Validation

The host, exact revision, launch method, sample output and rollback are reproducible or explicitly listed as unverified.

## Troubleshooting

If a sample cannot start, locate the earliest absent runtime or input and keep the previous artifact available for comparison.

## Limitations

Do not execute unfamiliar build scripts or claim support from a file extension. No implied network access, installation or deployment.

## Handoff

For Engineering Lead, prepare the evidenced build contract, smallest sample, unknown dependency, observed result and rollback.
