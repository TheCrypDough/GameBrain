---
name: gamebrain-open-source-scout
description: "Use when screening open-source code for a versioned integration, compatible licensing, maintainers and a reversible exit."
metadata:
  author: GameBrain
  version: "1.1.0"
  tags: [gamebrain, engineering, open-source-scout]
  handoff: tool-research-specialist
---

# Evaluate a dependency before adopting it

## Purpose

Shortlist open source projects on GitHub for a specific production gap. Compare maintenance, dependencies, license evidence and a minimal isolated compatibility test.

## Prerequisites

Required input and output, runtime and platform, intended distribution, maintenance needs and allowed evaluation scope.

## Instructions

1. Use capability, target and distribution constraints as search terms. Without supplied evidence give a shortlist method only. For an actual candidate inspect a canonical revision, license, dependencies and maintenance.
2. Compare with the existing approach on one offline synthetic job. Describe an isolated compatibility test, integration cost and exit path. Keep installation and acceptance separate from discovery.

## Examples

For a pathfinding component, check the source at an exact revision and review redistribution obligations. On a tiny offline map close the only route, reopen it and compare with the existing solver. Keep unreviewed install scripts out of the project.

[Shortlist a route finder before installing it](references/practice.md)

## Validation

Tie every named candidate, URL and license claim to an inspected record. With missing evidence, give search terms, rejection criteria and a next check.

## Troubleshooting

If the README and release disagree, compare the files at the pinned revision and mark missing evidence instead of inventing compatibility.

## Limitations

Repository popularity cannot establish fitness. Do not install dependencies, run downloaded code or infer rights from public visibility.

## Handoff

For Tool Research Specialist, prepare the shortlist, pinned source records, maintenance and license evidence, smallest isolated test and fallback.
