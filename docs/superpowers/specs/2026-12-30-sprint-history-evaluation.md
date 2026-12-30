# Two ways to complete one developer evaluation

**Recommendation for review · 30 December 2026**

This extends the [developer archive proposal](2026-12-30-developer-report-archive-design.md). It would change the earlier proposal that only a confirmed full PDF could supply a period result. An Admin could also confirm a complete set of official sprint results, even before generating a combined PDF.

## One evaluation, two ways to enter work

Create the evaluation once for the selected employee and exact date range. Store its planned sprint dates, stable sprint identifiers, point target, productive calendar, capacity and scoring rules. The quarter label, sprint number and nickname are display fields. Never treat “six files” as proof of six distinct sprints. Use the actual plan length.

| Action | What it records | What it can count toward |
| --- | --- | --- |
| Save a single completed sprint | One provisional PDF and one frozen sprint revision. The save happens automatically on successful Admin export. | Once marked official, one point in the sprint trend and one slot in that period. |
| Save progress to date | A cumulative provisional PDF referencing the specific sprint revisions it shows. | A progress view. It contributes no extra sprint or period result. |
| Build full report from saved sprints | One full PDF with fresh totals and charts, listing the source sprint revisions. | A candidate for the official period result. |
| Enter all sprints together | One full PDF with the same underlying sprint structure, without requiring individual PDFs. | The same confirmation and performance rules. |
| Continue from partial history | Load the saved official sprint revisions, enter missing rows, then review the full report. | One result for the same period. Editing an official row creates a proposed correction. |

A locked sprint freezes calculations. A saved report preserves the issued file. An official decision determines what counts in a trend. These are separate actions. A report can be official for a sprint while still provisional for the evaluation.

## Example of what an Admin sees

    ABS104 · Asha Rao      06 Apr – 29 Jun 2026
    5 of 6 sprints official                    In progress
    001  Official v1       002  Official v1       003  Official v2
    004  Official v1       005  Official v1       006  Awaiting review

    [Review Sprint 006]     [Continue evaluation]     [View history]

At six of six, offer **Build full report** and **Confirm period from sprints**. Building a PDF never changes the official result by itself. If a full report already exists, show the differences before asking whether to replace the selected source.

## Counting rules

1. Keep at most one selected revision per employee, evaluation and sprint. Store exact credited dates. Do not count a shared endpoint twice. Preserve company holidays, individual restricted leave and each sprint's actual allocation. A planned zero-day sprint needs an explicit exclusion with a reason. A zero-score sprint with productive days is a real observation.
2. A complete sprint set requires every expected slot accounted for, no overlapping productive days, no unexplained gaps and compatible rules. The individual provisional route still requires a locked, fully contained sprint that ended before today in India. A boundary-spanning sprint that cannot qualify needs the existing prorated full-report route. Keep incomplete reports available as drafts.
3. Use one official period source at a time. An Admin can select a complete set of approved sprint revisions or a confirmed full version. Save that selection as a fixed list of source revisions. No automatic switch when another report arrives. Prevent two official evaluation periods from claiming the same credited day.
4. When both sources exist, compare the actual sprint records, inputs, calendar and results. If identical, link the PDF to the existing result without adding a second observation. If different, show changes by sprint, including which hours, grade, tickets or rules changed. Require confirmation and a reason before changing history.
5. A later sprint correction flags an affected period for review. Keep the prior official trend value visible with its review status until an Admin confirms a replacement. Never rewrite signed PDFs. Preserve a dated record of which revisions were selected and superseded.
6. For trend details, use the same source as the selected period. If a full report is official, its sprint rows supply the breakdown. While a period is in progress, show individually approved sprints separately. Never combine different revisions of the same work into a single trend.

## Accuracy and duplicate checks

Use the original signed PDF for downloads. Combine validated structured inputs and unrounded frozen results for calculations. Sum earned and allocated points, then compute attainment as total earned divided by total allocated. Report the period target and coverage separately. Derive utilization and ticket rates from their counts. Never average percentages from unequal sprints, add cumulative totals or treat zero denominators as measured rates.

Match duplicates by normalized report content, scope, employee and evaluation, ignoring generation timestamps. A repeat export returns the original. A changed observation can require a new document version without changing the score. Two simultaneous saves must produce one entry for identical content. A changed revision or approval since the Admin opened the review requires a fresh comparison. Plan changes after the first approval require a revised plan and reconciliation of affected slots.

## Evidence from the current calculator

A synthetic six-sprint evaluation from 6 April through 29 June 2026 used a 90-point base, six hours per day, no holidays, and the same default rules throughout. Direct calculation and six serialized, reloaded sprint results both earned 83.62622950819674 out of 90, displayed as **83.63 and 92.92%**. The comparison used the existing calculation functions. No archive or PDF-generation implementation was exercised.

- Counting the six ranges independently produced 66 weekdays. Correct shared-boundary handling produced 61.
- Summing rounded sprint scores yielded 83.62. Rounding the final sum yielded 83.63.
- Six cumulative reports covering one through six sprints reference 21 rows in total, but only six distinct sprints.

## Historical analysis

Show the last four confirmed evaluations by default with a selector for two periods. Include attainment, target and coverage, the source of each result, change in percentage points, metric contributions, grade mix, hours and ticket rates. Link every result to its selected revisions. Flag scoring or capacity changes and avoid combining incompatible periods. Show missing periods as gaps. Keep provisional progress and official period performance separate.

## Decision for implementation

The recommended change is to allow confirmation of a complete official sprint set without forcing an Admin to generate a full PDF. Requiring a full PDF first is simpler for organizations where every finalized review needs one document. Both policies can support the two entry workflows and prevent duplicate counting. The system should implement one policy after approval.
