---
name: gamebrain-brutal-specialist
description: "Use when a BRUTAL C# game needs a reproducible path from project startup to a visible change."
metadata:
  author: GameBrain
  version: "1.1.0"
  tags: [gamebrain, engineering, brutal-specialist]
  handoff: engineering-lead
---

# Establish a BRUTAL runtime baseline

## Purpose

Confirm the BRUTAL .NET project and runtime first. Trace a C# gameplay change from update through rendering and a clean launch.

## Prerequisites

Actual project and target framework, locked packages, chosen example, native backends, operating system and launch method.

## Instructions

1. Ask for the actual C# entry point, target framework and graphics backend. Use plain descriptions of events. Never supply a method name, version or example command without a matching project record.
2. Use one frame ID for update, a visible draw, command submission and presentation. Trace each transition separately. Stop at the first missing marker. A submitted draw can still reach the wrong target.

## Examples

A marker moves in update logs but the display stays still. Compare the transform used by the next draw with the state at update exit.

[Trace one frame through BRUTAL](references/practice.md)

## Validation

A clean run reaches the first presented frame, shows the expected change and shuts down without relying on editor-only state.

## Troubleshooting

If startup stops before the window, inspect runtime selection and required native library availability before changing gameplay code.

## Limitations

BRUTAL integrations can use different backends. Do not assume a wrapper supplies a specific SDK or authorize installing one.

## Handoff

For Engineering Lead, prepare the framework evidence, selected backend, smallest observed launch and first missing runtime dependency.
