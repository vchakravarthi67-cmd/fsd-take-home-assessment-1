# Event Sync Service

A dependency-free Node.js service that ingests the CRM and calendar JSON exports, reconciles likely matches, and serves both a REST API and a browser interface.

## Run

Requirements: Node.js 18+.

```powershell
cd c:\Users\venat\Downloads\fsd-take-home-assessment
npm start
```

Open <http://127.0.0.1:8000>. The API is available at:

- `GET /api/health`
- `GET /api/meetings`

No dependency installation or build step is required.

## Approach

The ingestion step loads both JSON files at request time. Calendar records are first grouped when they share a date, attendee overlap, close start time, or strongly overlapping title/company. This detects the duplicate Pinnacle update in the calendar.

CRM records are matched to the remaining calendar groups using:

1. normalized date equality,
2. CRM client/company/name overlap with calendar title or attendee domain,
3. title similarity,
4. exact or nearby time as a secondary signal.

A match requires date equality and a minimum combined title/name/company score. Records that cannot be matched are retained as CRM-only or calendar-only records. This is deliberately conservative: it avoids combining unrelated meetings on the same day.

Malformed CRM dates such as `03-15/2025` are normalized. Malformed or missing ISO values are treated as unknown rather than crashing ingestion.

## Conflict handling

For reconciled meetings, the UI compares location, status, and time:

- CRM and calendar values are retained in `provenance`.
- Differences are listed in `conflicts`.
- Missing names, dates, or times are reported in `missing_fields`.
- Location comparison recognizes Zoom/Teams and normalizes common office-name differences.
- Calendar duplicate groups are identified explicitly so the original IDs remain visible.

Source badges distinguish CRM, calendar, and reconciled meetings. Every card includes source-data details.

## Key decisions

- Use Node.js built-in HTTP and test modules instead of a framework to keep setup and submission self-contained.
- Canonical displayed titles and dates prefer CRM data when both sources have them, then fall back to calendar data.
- The duplicate same-source rule is handled before cross-source reconciliation.
- Data is not written or mutated; reconciliation is repeatable and derived from the supplied files.

## Tests

```powershell
npm test
```

## Time spent

Approximately 2.5 hours, including implementation, reconciliation rules, UI, README, and tests.

## Future improvements

With more time, I would add persisted ingestion timestamps, configurable matching thresholds, fuzzy-name matching, timezone handling, pagination, and automated API/UI tests. I would also add a reconciliation review queue for ambiguous low-confidence matches.
