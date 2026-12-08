# AI Collaboration Notes

This assessment was implemented with AI coding assistance.

## Planning

AI help was used to:

- break the requirement into ingestion, reconciliation, API, and UI pieces,
- identify malformed dates and timestamps from the supplied JSON,
- propose a conservative matching algorithm that minimizes false merges,
- review the expected conflict and duplicate cases.

## Decisions made

The final implementation deliberately kept reconciliation deterministic and explainable. Matching is based on normalized dates plus title, client/company, and attendee-domain overlap. It does not use external services or probabilistic libraries.

Source records remain intact in each meeting's `provenance` field. Conflict detection is separate from reconciliation so all original values remain visible even when one value is chosen for display.

## Verification

AI-assisted implementation was followed by focused unit tests for date normalization, source attribution, location conflicts, calendar duplicate grouping, and calendar-only/CRM-only records.
