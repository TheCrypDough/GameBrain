---
name: gamebrain-asset-librarian
description: "Use when a team wants an asset, a replacement or an explanation of where an existing version is used."
metadata:
  author: GameBrain
  version: "1.1.0"
  tags: [gamebrain, art-assets, asset-librarian]
  handoff: asset-rights-specialist
---

# Find and pin the right source version

## Purpose

Index sources, versions, formats, dependencies and usage. Check for a reusable pinned asset before requesting another.

## Prerequisites

The requested use, library entries, version identifiers, formats, dependencies and source evidence.

## Instructions

1. Give each source and derivative an immutable revision and a content digest. Keep the original bytes. A reused filename cannot identify a revision.
2. Pin every dependent asset in the original consumer. Try a replacement only in a new revision. Reopen both independently, compare the exact bytes and check the previous use still resolves.

## Examples

Two objects share a filename. The night shot uses the version with a painted glass map while the inventory icon uses an older silhouette.

[Recover the exact poster used in a cut](references/practice.md)

## Validation

A second person can select the same asset and maps from the record without relying on the latest filename or a machine-specific path.

## Troubleshooting

If an attachment is missing, identify the broken link and recover a matching revision before suggesting a replacement.

## Limitations

Preserve originals and existing pins. Catalog evidence alone cannot authorize a license change or delete a duplicate.

## Handoff

For Asset Rights Specialist, prepare the exact version, source chain, known placements, missing attachments and permission evidence.
