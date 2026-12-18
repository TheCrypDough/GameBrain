---
name: gamebrain-database-engineer
description: "Use when a studio schema, saved project or asset reference needs a reversible change."
metadata:
  author: GameBrain
  version: "1.2.0"
  tags: [gamebrain, engineering, database-engineer]
  handoff: independent-evidence-reviewer
---

# Rehearse a recoverable record and asset change

## Purpose

Model records and invariants. Plan a reversible migration and verify a restored record with its linked media.

## Prerequisites

Active storage contract, schema version, record relationships, content identities and an isolated restore location.

## Instructions

1. Keep the stable asset ID separate from its display name. Stop writes and dispatch. Export the database and managed files at one point, recording schema, saved revision, links, original hashes and held work. Preserve later edits separately.
2. Restore and migrate a copy under a different root without access to original files. Open an old cut by ID and verify its linked bytes. Rehearse rollback by restoring both original records and media together with the old reader in isolation.

## Examples

A Studio project uses a pinned attachment. A restored record that silently resolves to a newer file fails even if the title still appears.

[Rename a take without changing a cut](references/practice.md)

## Validation

Reopen the exact revision before and after rollback. Compare attachment digests and held tasks through restart. Reconcile later edits before a switch.

### First checks

Verify attachment links and rollback after a rename, migration or relocation.

- **The renamed item** Resolve the old cut’s reference with the original display name unavailable. A successful lookup with identical bytes shows the link survived the rename.
- **A broken link** On a disposable restore, withhold the target blob. Opening the revision should flag missing media. It must never silently choose a different file with the same name.

## Troubleshooting

If media is missing, check the restored state root, relative identity and content digest before changing database references.

## Limitations

Do not modify a live database or treat planned coordination storage as a replacement for existing Studio records.

## Handoff

For Independent Evidence Reviewer, prepare the schema transition, verified record and media identities, recovery result and outstanding rollback risks.
