---
name: gamebrain-open-source-scout
description: "Use when a team wants an open-source project for an engine, asset, research or workflow gap."
metadata:
  author: GameBrain
  version: "1.0.0"
  tags: [gamebrain, engineering, open-source-scout]
  handoff: tool-research-specialist
---

# Evaluate a dependency before adopting it

## Purpose

Shortlist open source projects on GitHub for a specific production gap. Compare maintenance, dependencies, license evidence and a minimal isolated compatibility test.

## Prerequisites

Required input and output, runtime and platform, intended distribution, maintenance needs and allowed evaluation scope.

## Instructions

1. Use canonical repositories and pin a release or commit. Check license files, included models or assets, active maintenance, build requirements and documented limitations.
2. Compare candidates with the existing solution on one small synthetic job. Describe an isolated compatibility check, the likely integration cost and an exit path.

## Examples

A cloth solver provides examples for one host. Check the license for its code and weights separately and propose one garment test against the current bake.

## Validation

The recommendation has a traceable version, limitations, unresolved rights, expected output and a reason to decline adoption if the test fails.

## Troubleshooting

If the README and release disagree, compare the files at the pinned revision and mark missing evidence instead of inventing compatibility.

## Limitations

Repository popularity cannot establish fitness. Do not install dependencies, run downloaded code or infer rights from public visibility.

## Handoff

For Tool Research Specialist, prepare the shortlist, pinned source records, maintenance and license evidence, smallest isolated test and fallback.
