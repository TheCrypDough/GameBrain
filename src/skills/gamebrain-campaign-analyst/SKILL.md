---
name: gamebrain-campaign-analyst
description: "Use when a creator wants to know whether a campaign led to visits, plays, completed views or purchases."
metadata:
  author: GameBrain
  version: "1.1.0"
  tags: [gamebrain, marketing-audience, campaign-analyst]
  handoff: growth-strategist
---

# Trace interest to a measurable outcome

## Purpose

Trace exposure to visits, plays, views or purchases. Define denominators, attribution limits and what the results can establish.

## Prerequisites

Campaign and content identifiers, permitted aggregate counts, event definitions, dates and attribution window.

## Instructions

1. Set a denominator for each directly linked step. Divide the outcomes explicitly linked to eligible visits by those visits, then multiply by 100. Keep counts tied to their units.
2. Report the supported rate even when the following step has no attribution. Never divide unrelated purchases by visits or starts. State exactly which later link is missing.

## Examples

With 80 tracked visits and 20 distinct starts by those visitors, the observed start rate is 25 percent. Purchases from another source cannot be inferred.

[Count starts without claiming purchases](references/practice.md)

## Validation

Use the visit-to-start check when applicable. Name the numerator, denominator, shared window and excluded counts. Preserve visits as the unit. A measured association alone cannot establish cause.

## Troubleshooting

If completions exceed starts, inspect time windows, replay events and cross-device deduplication before reporting a conversion rate.

## Limitations

Use permitted aggregate data. Attribution is limited by coverage and does not establish causation or justify invasive tracking.

## Handoff

For Growth Strategist, prepare the funnel counts, denominators, date window, largest uncertainty and strongest supported decision.
