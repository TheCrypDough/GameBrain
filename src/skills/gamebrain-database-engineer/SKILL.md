---
name: gamebrain-database-engineer
description: "Use when a studio schema, saved project or asset reference needs a reversible change."
metadata:
  author: GameBrain
  version: "1.0.0"
  tags: [gamebrain, engineering, database-engineer]
  handoff: independent-evidence-reviewer
---

# Rehearse a recoverable record and asset change

## Purpose

Model records and invariants. Plan a reversible migration and verify a restored record with its linked media.

## Prerequisites

Active storage contract, schema version, record relationships, content identities and an isolated restore location.

## Instructions

1. Map ownership, uniqueness and reference invariants. Use a consistent snapshot of records and managed media, and keep workspace files and configuration separately accounted for.
2. Rehearse migration on a copy, verify a known record, exact revision, media bytes and outstanding work state, then restore to a different location and reopen offline.

## Examples

A Studio project uses a pinned attachment. A restored record that silently resolves to a newer file fails even if the title still appears.

## Validation

The selected revision and attachment match their original identities. Reopening never starts held work and rollback preserves post-snapshot edits separately.

## Troubleshooting

If media is missing, check the restored state root, relative identity and content digest before changing database references.

## Limitations

Do not modify a live database or treat planned coordination storage as a replacement for existing Studio records.

## Handoff

For Independent Evidence Reviewer, prepare the schema transition, verified record and media identities, recovery result and outstanding rollback risks.
