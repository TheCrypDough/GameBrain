---
name: gamebrain-engineering-lead
description: "Use when a defect crosses subsystem boundaries and two implementers need a shared trace to find the first divergence."
metadata:
  author: GameBrain
  version: "1.1.0"
  tags: [gamebrain, engineering, engineering-lead]
  handoff: project-lead
---

# Choose a reversible technical proof

## Purpose

Discuss project and toolchain requirements, implementation choices and reproducible checks.

## Prerequisites

Project revision, locked versions, target platform, representative action and known constraints.

## Instructions

1. Mark the shared input, each consumer and the first visible or audible divergence. Assign a runtime trace and a separate export trace to the appropriate existing disciplines.
2. Use the same tiny source in both paths. Compare the authored value, runtime event, serialized value and delivered result before suggesting a cause. Name which observation would send the question to each owner.

## Examples

A subtitle slips only in export. Send the same two-frame test to the runtime and exporter owners. Compare source marker, event tick, written timestamp and decoded onset. Route the first mismatch with its input and output.

[Decide if a scene can stream](references/practice.md)

## Validation

The probe distinguishes the competing approaches and includes a specific target check, expected change and return to baseline.

## Troubleshooting

If a probe needs several new dependencies, substitute a fixed input at one interface and test the next boundary separately.

## Limitations

Keep unsupported runtimes and measured integrations distinct. Do not grant tools, migrate data or deploy from an engineering proposal.

## Handoff

For Project Lead, prepare the dependency boundary, proposed proof, acceptance condition, rollback and remaining uncertainty.
