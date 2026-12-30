# Scoring framework

These examples use the [4.12.0 defaults](../src/constants.js). Review the active values in **Admin → Evaluation Parameters → View rules**. The **Framework** tab uses the active configuration for worked examples. [scoring.js](../src/scoring.js) computes each result and the quarterly summary.

## Quarter allocation

The financial quarter is a label. The evaluation dates determine which productive days count toward the base score. Both endpoints are inclusive. Count weekdays excluding company holidays. A holiday on a weekend removes no additional day.

```text
daily rate        = quarter base / productive days in evaluation period
sprint base       = daily rate × productive sprint days inside the period
allotted hours    = daily capacity × productive days in the whole sprint
allocated points  = sprint base × parameter weight
achieved points   = allocated points × parameter multiplier
sprint score      = sum of the four achieved values
quarter score     = sum of sprint scores
```

The default base is **90 points** and daily capacity is **6 hours**. The daily rate is zero if there are no productive days. The summary clamps remaining days and remaining base at zero. A multiplier above 1 can lift achieved points above the allocation. A negative multiplier can deduct points.

- The suggested end date is 84 days after the start. Locking an untouched period creates drafts at 14-day intervals. Successive sprints share an endpoint, counted only by the earlier sprint. Resolve overlapping productive days before locking the affected sprint or exporting the affected report. Provisional checks apply to the included locked sprints. Base score and daily capacity must both be positive.
- A sprint crossing the period boundary uses the full sprint to calculate percentages. For example, ten working days with four inside the period give 60 allotted hours and four days of base credit.
- The quarter denominator excludes company holidays. A developer's restricted holiday reduces that sprint's allotted hours and, if inside the period, its base points. It does not change the quarter's daily rate.

## Parameters

Each input is for the current sprint. Negative hour and ticket counts are treated as zero. A sprint with no hours and no assigned, closed or reopened tickets scores **zero across all four parameters**, including Code Quality. Weights should total 100%. The app warns if they do not.

| Parameter | Default weight | Calculation |
| --- | ---: | --- |
| Planned Hours | 40% | (Completed hours + collaboration hours) ÷ allotted hours × 100. Exclude rework. Band lookup caps utilization at 100%. |
| Code Quality | 20% | The team lead selects a grade, cross-checked against the CQI. |
| Efficiency | 40% | Tickets Marked Closed by the developer ÷ Tickets Assigned × 100. Closing more than assigned can exceed 100%. |
| Issue Persistence | 0% | Tickets Reopened by QA ÷ Tickets Marked Closed × 100. Each reopen counts. |

Efficiency and Issue Persistence share one **Tickets Marked Closed** value. QA can reopen work closed in this sprint or earlier for failed acceptance criteria, regression bugs, unmet technical standards, environment errors or similar issues. QA may act directly or on a recommendation from Product Management, the Engineering Team Lead or the Engineering Manager.

Rework hours stay out of Planned Hours. Reopens can also lower the Issue Persistence multiplier. With its default 0% weight, that second effect contributes zero points.

## Band boundaries in 4.10.0

[Band lookup](../src/utils.js) rounds the percentage to six decimal places before comparing it to the numeric bounds. This keeps 2.4 hours out of 6 at exactly 40%. The displayed percentage may be rounded further.

A band normally covers **(min, max]**. At a shared edge the lower band receives the exact value. The bottom band includes its minimum. A band with **Below max** checked (`exclusiveMax: true`) excludes its maximum and gives that value to the band starting there. The labels are shorthand for these numeric ranges. For example, 90.5% Efficiency falls in `91-100%`.

| Planned Hours | Percentage p | Multiplier |
| --- | --- | ---: |
| 91-100 | 90 < p ≤ 100 | 1.75× |
| 81-90 | 80 < p ≤ 90 | 1.50× |
| 71-80 | 70 < p ≤ 80 | 1.20× |
| 61-70 | 60 < p ≤ 70 | 1.00× |
| 51-60 | 50 < p ≤ 60 | 0.75× |
| 41-50 | 40 < p ≤ 50 | 0.50× |
| 30-40 | 30 ≤ p ≤ 40 | 0.30× |
| Below 30 | 0 ≤ p < 30 | 0.00× |

| Efficiency | Percentage p | Multiplier |
| --- | --- | ---: |
| 100%+ | p > 100 | 1.30× |
| 91-100% | 90 < p ≤ 100 | 1.10× |
| 81-90% | 80 < p ≤ 90 | 0.80× |
| 70-80% | 70 ≤ p ≤ 80 | 0.40× |
| Below 70% | 0 ≤ p < 70 | 0.20× |

**Zero assignments** earn no Efficiency credit (0×). Closing zero of a positive number assigned falls in the bottom band.

| Issue Persistence | Percentage p | Multiplier |
| --- | --- | ---: |
| 0-10% | 0 ≤ p ≤ 10 | 1.50× |
| 11-20% | 10 < p ≤ 20 | 1.00× |
| 21-30% | 20 < p ≤ 30 | 0.70× |
| 31-40% | 30 < p ≤ 40 | 0.30× |
| 40%+ | p > 40 | −0.50× |

**Zero closures** select the last configured Issue Persistence band. Keep the worst band last when reordering. Its configured label appears in the workspace breakdown and PDF.

### Code Quality

| Grade | Multiplier |
| --- | ---: |
| Outstanding | 1.50× |
| Good | 1.30× |
| Satisfactory | 1.00× |
| Needs Improvement | 0.60× |
| Unsatisfactory | 0.30× |
| Poor | −0.30× |

New sprints start with Satisfactory. If the configured list no longer contains the selected label, the open sprint earns zero Code Quality points. Select a valid grade to enable sprint locking and PDF export. A locked sprint keeps its score until unlocked, even if rules, holidays or the daily rate change. Locks are in-memory snapshots and disappear on reload.

## Worked example

A 90-point base over 60 working days gives 1.5 points per day. Ten productive days inside the evaluation earn 15 base points and provide 60 hours of capacity.

| Parameter | Input | Band or grade | Calculation | Points |
| --- | --- | --- | --- | ---: |
| Planned Hours | (40 completed + 8 collaboration) / 60 = 80% | 71-80 | 15 × 0.40 × 1.20 | 7.20 |
| Code Quality | Lead assessment | Good | 15 × 0.20 × 1.30 | 3.90 |
| Efficiency | 40 closed / 50 assigned = 80% | 70-80% | 15 × 0.40 × 0.40 | 2.40 |
| Issue Persistence | 2 reopened / 40 closed = 5% | 0-10% | 15 × 0.00 × 1.50 | 0.00 |
| **Sprint total** | | | | **13.50** |

## Holidays and date edits

Admins maintain named company holidays and the optional holiday pool in **Admin → Holiday calendar**. A sprint can hold one restricted holiday, chosen from the pool on a weekday the sprint counts. A company holiday or an endpoint counted by the previous sprint is ineligible. Each developer may use one restricted holiday per calendar year. A period crossing New Year can include two across separate sprints. The workspace and PDF summarize only holidays within the period.

In shared mode choose the active directory record before recording time off. Standalone use prefers the Employee ID, then the name, and otherwise checks only this evaluation. Shared mode requires Admin unlock. The Worker's Durable Object processes changes one at a time, checking the previous claim and destination before saving a move in a single write. It rejects a conflicting claim or stale previous date.

Clearing a holiday or removing its sprint releases the recorded claim under its original identity. A failed release leaves the sprint and selection visible. Clear the holiday before an edit would move it outside the sprint, including changes to a shared boundary. Reversed sprint dates block locking and export.

## Changing the configuration

Use **Evaluation Parameters → Import JSON** for a saved scoring configuration. It contains weights, grade options, bands, ISO company holiday strings, names and the restricted pool. [Bulk data files](../samples/README.md) have a separate format. The browser and Worker reject empty configurations, unknown fields and unrelated datasets such as private usage exports. The configuration loader validates calendar dates, converts numeric strings to numbers, reads a null maximum as unbounded, and requires a boolean for `exclusiveMax` when present.

For pre-version-2 bands, migration updates only rows matching the old default label and bounds without an explicit `exclusiveMax`. It retains custom multipliers, renamed bands and edited ranges. The resulting configuration carries `bandsVersion: 2`. If shifting an Efficiency threshold would split a previously shared edge, the original Efficiency group is preserved together. Check that custom ranges cover all expected values. Overlapping matches use the first matching row, and a gap falls through to the last row.

## Verification

Use `npm test` for calculation, migration, validation and calendar tests. Run `node --test worker/*.test.mjs` to verify API behavior and storage. Run `npm run test:e2e` for Chromium coverage of the workspace, PDF and holiday workflows. See [Contributing](../CONTRIBUTING.md) for setup.

## Shared evaluation history

The daily rate uses company working days. Credited days also exclude dates outside the developer's employment intervals and recorded restricted leave. The entire schedule establishes ownership of shared endpoints, including in single-sprint reports. Zero work requires explicit confirmation to become official. Calendar or employment changes can require a new review. A previously issued PDF keeps its original values.

Period trends use one explicit confirmation for each developer and date range. A full report or a complete set of approved individual sprints can supply that result. Progress snapshots and additional versions give no extra credit. The Worker blocks overlapping official periods and checks elapsed time, locks, work and calendar coverage. Comparisons pool unrounded totals only for compatible scoring rules, capacity and designation. Cross-period rows retain their prorated points and are excluded from whole-sprint workload ratios.
