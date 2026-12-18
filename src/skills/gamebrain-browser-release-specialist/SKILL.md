---
name: gamebrain-browser-release-specialist
description: "Use when a web game or interactive screening must start without the development server or cached assets."
metadata:
  author: GameBrain
  version: "1.1.0"
  tags: [gamebrain, release-distribution, browser-release-specialist]
  handoff: packaging-specialist
---

# Verify a web package from a fresh origin

## Purpose

Check web packaging, asset paths, first load, touch controls and browser audio startup in a fresh session.

## Prerequisites

Exact archive, entry file, public path assumption, required headers, supported browsers and offline promise.

## Instructions

1. Inspect the entry point, case-sensitive relative paths and bundled data. Use a private clean origin at the intended path depth and record the first missing request.
2. Try empty cache, first deliberate audio gesture, keyboard and touch, tab suspension and restart. Check offline use separately only when promised.

## Examples

A movie starts at the site root but fails from a share subfolder. Trace the first absolute asset URL and verify the relative path in the packed copy.

[Test a ZIP below a site folder](references/practice.md)

## Validation

The intended build opens from a clean session, accepts the first action and replays without dev-only requests, stale files or duplicate sound.

## Troubleshooting

If only returning users fail, compare service-worker scope and cached revision with a fresh profile before changing the package.

## Limitations

Keep any test origin private. Local browser proof cannot establish a public deployment or a physical phone result.

## Handoff

For Packaging Specialist, prepare the archive identity, entry path, request failure, first gesture and fresh versus repeat results.
