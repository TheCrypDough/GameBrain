---
name: gamebrain-engineering-lead
description: "Use when a defect crosses subsystem boundaries and two implementers need a shared trace to find the first divergence."
metadata:
  author: GameBrain
  version: "1.2.1"
  tags: [gamebrain, engineering, engineering-lead]
  handoff: project-lead
---

# Choose a reversible technical proof

## Purpose

Discuss project and toolchain requirements, implementation choices and reproducible checks.

## Prerequisites

Project revision, locked versions, target platform, representative action and known constraints.

## Instructions

1. Run one minimal scene across the pipeline. For timing, track one cue on one clock. Engineering records scheduling and dispatch. Match the stored value to import, then check presentation.
2. Assign the first mismatch to its owner. Repeat the same load and unload for cumulative faults. For memory, compare retained objects after settling and trace the surviving reference.

## Examples

A subtitle slips only in export. Send the same two-frame test to the runtime and exporter owners. Compare source marker, event tick, written timestamp and decoded onset. Route the first mismatch with its input and output.

[Decide if a scene can stream](references/practice.md)

## Validation

The probe distinguishes the competing approaches and includes a specific target check, expected change and return to baseline.

### First checks

Trace the same timing marker through a runtime and an export before assigning a bug.

- **The stored value** Freeze one revision. Convert the source, serialized value and imported value to the same units, origin and rate. An import difference can resemble an export error.
- **The playback event** On one revision compare the scheduled event, its actual callback and the presented frame. If only the last one differs, inspect presentation delay.

## Troubleshooting

If a probe needs several new dependencies, substitute a fixed input at one interface and test the next boundary separately.

## Limitations

Keep unsupported runtimes and measured integrations distinct. Do not grant tools, migrate data or deploy from an engineering proposal.

## Handoff

For Project Lead, prepare the dependency boundary, proposed proof, acceptance condition, rollback and remaining uncertainty.
