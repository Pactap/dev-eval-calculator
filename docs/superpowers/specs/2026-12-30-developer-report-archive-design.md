# Developer directory and private report history

**Proposed design for review · 30 December 2026**

## Outcome

An Admin chooses a developer once and can later find every new full and provisional PDF issued for that employee, across browsers and quarters. The employee ID identifies one history. There is no separate buyer account. The public calculator still supports manual details, unsigned exports and fingerprint verification.

## Approaches

The owner chose a private shared Cloudflare archive over a browser-only archive. Shared storage lets an authorized Admin retrieve an original from another device, at the cost of storing personnel data on Cloudflare. A browser-only archive would keep uploads limited to fingerprints but lose access across devices or when site data is cleared. Existing verification fingerprints cannot recreate an earlier PDF.

## Workflow

1. Unlock Admin on the shared calculator. **Admin → Developers** lists active developers and offers **Add developer**. Enter a full name and employee ID. Date of joining is optional. Use the calculator's existing ID normalization, show the canonical ID before saving and reject duplicates. Names may repeat. Start empty without inferring people from holiday claims.
2. **Workspace → Developer details** switches to a single searchable, keyboard-accessible dropdown after unlock. Search by name or ID. Selecting one row fills both together plus the recorded joining date. These details are read-only in the workspace. A link to add the first developer leaves the evaluation intact. Manually entered details never silently create or select a record.
3. **Reports** shows the selected developer and explains that an Admin export saves a signed copy to the private archive. Both report modes require an active selection. Keep the current scoring, provisional eligibility, charts, filenames, dates in India and verification QR. Download only once the original is saved and its registration verified.
4. **Admin → Developers → Report history** lists newest first, with quarter and evaluation dates, type, included sprint range, generation time in India and **Download original**. Filter by quarter and type. Show an empty state for new people. Load file contents only on request. Preserve distinct versions even on the same date. Reuse an identical saved report.

Example using synthetic details

    Developer   [ Asha Rao · ABS104          ▾ ]
    Employee ID   ABS104       Joined   12 Apr 2024

    Asha Rao · ABS104                  Report history
    Quarter [All ▾]                    Type [All ▾]
    Q3   Full          042–047   30 Dec 2026  16:25 IST   Download original
    Q3   Provisional   042–044   18 Nov 2026  10:14 IST   Download original

## Duplicate checks and report versions

Group by canonical employee ID and inclusive evaluation start and end dates. A quarter label alone is ambiguous across years. Keep full and provisional versions in separate lists within the period. Identify the exact set of included sprints by their counted dates and included days. Do not infer coverage from first and last sprint numbers. Both lists remain accessible after a full report becomes official.

Before creating a signed copy, show any existing reports for this developer and period. A provisional with a different set of completed sprints is an additional progress snapshot. Distinguish added, omitted and changed sprints. A new full export never overwrites a provisional. Use an explicit review step when information has changed for the same coverage or when full reports already exist.

| Situation | What Admin sees and what is stored |
| --- | --- |
| Same inputs and report content, even on another date | “Already saved” with the original time, version and **Download original**. No extra entry, signature or change to official status. |
| An older version matches, but a newer one exists | Identify the matching version and the current official version separately. Never roll back by downloading. |
| More completed sprints since the previous provisional | Show the additional coverage. **Save progress report** creates one new provisional snapshot. |
| Changed score, identity details, allocation, rules, feedback, or sprint details | Show relevant differences and the previous version. Offer **Cancel**, **Download previous** and **Save new version**. Require a correction note if revising an official result. |
| Two Admins save concurrently or a request is retried | Recheck atomically on the server. Reuse the winner for identical content. If a distinct version appeared since review, refresh the comparison and ask again. A lost response must not result in two entries. |
| Similar period with different dates | Warn about overlapping counted days and link to the other history. Allow a distinct archived version, but require explicit resolution before both periods could affect totals. |

Use two separate checks. Compute a versioned fingerprint of the normalized report content for duplicates, and retain the existing SHA-256 fingerprint of the PDF bytes for verification. Recompute the content fingerprint at the Worker. Include identity as printed, period, type, all included sprint values and dates, relevant calendars, actual scoring inputs and results, and feedback. Normalize representations of the same value, including stable key ordering and equivalent ID formats. Ignore timestamps, generated IDs, transient UI fields and file metadata. A cosmetic template or app version change alone does not create a new evaluation. Never decide equivalence from the total score or filename. No automatic replacement, including for a correction with an unchanged score.

An issue date alone never changes the content fingerprint. If an elapsed sprint changes the printed outlook, include the changed eligibility, warning and forecast data in the comparison. Explain the difference as an updated outlook. It can be saved as a new version without automatically changing an official selection.

## Official history

The owner chose explicit Admin confirmation over automatically selecting the latest full report. A newer file can still be a draft. Saving, downloading and verifying never change the official selection.

- **Mark official** is available only for a saved full report. Show the person, exact dates, coverage, warnings, score and the effect on trends. Require confirmation. Keep existing export eligibility. Show incomplete periods, uncovered productive days, open or partial sprints and changed rules prominently before confirmation. Never mark a provisional report official.
- At most one full version is official per developer and exact date range. **Replace official** compares old and new side by side and requires a reason and a second explicit confirmation. In a single checked update, change the active reference and append a dated decision record. The original stays downloadable, verifiable and labelled **Superseded**. Keep an official reference separate from immutable PDFs so an approval does not change signed bytes.
- An incorrectly assigned period can be withdrawn from trends with confirmation and a reason. Preserve the selection history. For overlapping periods, refuse a second official result sharing credited productive dates. Show the conflict and allow withdrawal or correction first. A shared endpoint counted once is valid. Use the server's current selection revision to reject a stale confirmation. Current shared access records an Admin action and time, without claiming a named reviewer.
- Public verification continues to mean that registered bytes match. It reveals neither the developer nor which version is official. The private history shows the current designation and decision timeline.
- Freeze the credited productive dates at sprint lock. If changing the period would change the credited dates or leave them outside the period, allow saving the full draft with a warning. Require re-locking affected sprints and saving a corrected version before that result can become official. Check overlap against the frozen credited dates on the server.

## Data for future modules

Save a versioned, immutable evaluation record alongside each distinct original PDF. Capture the directory identity at issue, actual dates and quarter label, type, issue time, included sprints, counted days, working-day exclusions, base and earned points, allocated and achieved points per metric, hours, ticket counts, selected grade, scoring bands, weights, daily capacity, lock state, app version and the rules actually used for each score. Capture rules at sprint lock so later configuration changes cannot rewrite a frozen result. Reuse identical rule snapshots within a report. Retain the file fingerprint, content fingerprint and feedback in the private record. Record only the included work, not other employees, unrelated configuration or excluded drafts. Keep history queries small and avoid fetching PDF bytes or manager comments for charts.

The archive covers new reports. Previously downloaded PDFs and old fingerprints cannot reconstruct the underlying sprint inputs. No extraction, backfill, employee ranking or automatic performance judgement is included.

## Developer performance

Under **Admin → Developers → Performance**, show a summary followed by a trend chart, metric breakdown and links to source versions. Default to the last four available official periods in date order, with a date filter and a comparison between any two official periods. Show actual dates even where quarter names repeat. No official report means **No official result**, never zero. One period is sufficient for a summary but not a change calculation. Gaps remain visible.

    Asha Rao · ABS104        Official results        [Last 4 periods ▾]
    Latest   94% of allocated base     Change   +6 percentage points
    Period       Earned / allocated    Result   Coverage     Source
    Apr–Jun        79.2 / 90             88%       6/6       Full v1
    Jul–Sep        75.2 / 80             94%       5/5       Full v2
    Oct–Dec        No official result                      View progress

- Lead with earned points divided by the selected report's allocated base, alongside raw points, quarter target and productive-day coverage. Preserve results above 100% and below zero. The example has fewer raw points but a higher share of its smaller allocation. Express changes in percentage points. A combined result across compatible periods uses total earned divided by total allocated, never the mean of displayed percentages.
- Explain what changed through Planned Hours, Code Quality, Efficiency and Issue Persistence. Show metric contributions, raw hours and ticket volumes together with rates. Aggregate numerators and denominators before division. Zero denominators produce gaps. Show grade distributions rather than averaging text labels. Keep scoring fallbacks separate from measured rates.
- Flag rule, capacity, coverage, grading-scale and weight changes. Compare recorded results as issued. Suppress a combined figure or automatic improvement claim when periods have materially different scoring rules. Show a side-by-side explanation instead. Do not total whole-sprint hours or tickets twice when a sprint spans periods. Exclude those ambiguous rows from combined volume and rate calculations with a visible explanation. Keep their already prorated points for distinct credited dates.
- **Progress** is a separate view for a selected period. Show provisional snapshots by generation time and exact sprint coverage. Compare matched sprints or show the change in coverage. Never sum cumulative snapshots or add them to a full result. Full versions awaiting confirmation remain available in history. Every chart links back to the report used.

For the first release, combine periods only when each uses a single consistent scoring formula, daily capacity, metric weights and active metric scales. Compare band boundaries and multipliers even if an active band was unused. Ignore purely cosmetic label edits and rules for a zero-weight metric. A different base or period length alone is allowed. Show mixed or incompatible periods individually with the reason. Do not calculate a percentage when allocated base is zero.

## Identity and privacy

- Admin can correct a name or joining date, deactivate a developer and restore that record. Employee IDs are immutable and never reused. Past PDFs keep their original details. Inactive people remain searchable in Admin history and are excluded from new selections. No hard deletion, public directory, employee portal or bulk import in this release.
- Unlocking with a draft prompts for a directory selection. Keep work when the selected ID matches the draft. If a draft has no ID, require explicit confirmation before assigning it. When switching to another employee with existing work, offer **Cancel** or **Start fresh**. Keep the evaluation period, clear employee-specific inputs, scores, locks and notes, and never silently move or release existing holiday claims. Preserve the existing Admin usage correction flow.
- Shared restricted holiday changes require the selected developer. Block identity changes while saving or exporting. On lock or expired authorization, clear directory and history data, private selection, download URLs and employee-specific state. Warn before a manual lock would discard unsaved Admin work. Ignore late responses from prior sessions. Retain no private directory or reports in public settings, browser caches or local storage.
- The existing shared Admin credential grants access to all developers. Public verification uploads only a fingerprint and returns the existing verification result. The QR opens the verifier and contains no archive address or employee data. Public exports never enter the archive. No public report links.
- The private shared archive applies to builds connected to the Worker. Offline-only builds keep existing local behavior with a clear “Local only · no shared archive” notice. A shared build never falls back to local signing on an outage.

## Proposed implementation

### Decisions from design review

- Treat Admin as the existing trusted issuer. The calculator builds both the PDF and archive record from one frozen selection. The Worker checks the ID, name and revision against the directory and signs the actual bytes. It does not read text back out of the PDF or independently certify its contents.
- Keep the existing session lifetime. Lock, reload or a rejected credential clears private state. A network outage or rate-limit response leaves the draft intact. No new inactivity timer.
- When the archive goes live, close fingerprint-only registration for new reports. Older clients must refresh to export as Admin. Existing signatures remain verifiable. Deploy the archive-capable Worker first, confirm it with synthetic records, then publish the frontend. Rollback must keep the archive requirement or pause new signing. Never silently create a gap in history.

- Extend the existing private Worker and SQLite-backed SharedState object. Use separate private records for developer profiles, indexed report metadata and PDF bytes. Keep public configuration, usage records and legacy signature lookups separate. No public bucket, external service or new runtime package. Use immutable report IDs, bounded lists and indexed lookups per developer. Keep the existing Admin origin, credential, transport and rate checks on every directory and archive operation. Use revision checks for edits.
- Add a bounded Admin upload for the original PDF plus validated metadata. The Worker resolves the active ID and profile revision, checks PDF type and size, hashes the actual bytes and uses existing signing and verification functions. Save the report, immutable identity snapshot, index entry and signature consistently before returning success. Reject stale identity, wrong scope, unknown or inactive IDs and mismatched digests. A retry of the same export uses the same generation ID and bytes. A confirmed export with distinct content gets a new ID. Never print request bodies, keys or employee details to logs.
- Keep historical fingerprint verification working. Only the new Admin export flow can report archive success. A failed save shows a retryable error, keeps the draft and never issues an unarchived signed download. Fetch originals through authenticated requests, check ownership and integrity, and return attachment responses with no-store headers. Never regenerate a past report from current scoring rules.
- Use the existing Cloudflare storage for this initial volume. Confirm file and storage ceilings before rollout. Provide a clear error on any limit and avoid silent truncation. No automatic expiry in this version. Agree on personnel-record retention and authorized access before production rollout.

## Additional acceptance checks

Re-export on another day and retry after a lost response. Verify one stored PDF. Save two concurrent identical requests and two distinct requests with stale versions. Change feedback only, correct a score, add a sprint, omit a middle sprint and rename a developer. Distinguish new work from revisions. Confirm that one full version contributes, a newer unconfirmed version does not, and a confirmed replacement changes the trend once. Test withdrawn and overlapping periods, same quarter labels in different years, cross-boundary sprints, changed weights, zero denominators, different bases and public verification of superseded files. Check that history and analytics stay private on lock and that original bytes remain unchanged.

## Acceptance and rollout

Test duplicate normalized IDs, same-name developers, private access before and after lock, safe draft switching, identity edits, stale selections, inactive developers, history pagination and filters, and correct holiday ownership. Generate full and provisional PDFs in a shared synthetic fixture, retry a failed save, retain two distinct exports, retrieve from a second Admin session and compare exact bytes. Test changed files, an unavailable registry, unauthorized access and preservation of public exports and existing verification. Run app and Worker tests, production build, parallel and serial browser suites, release and privacy checks. Update the privacy notice and backup documentation.

The earlier 4.11.0 changes remain uncommitted. No commit, push, real personnel data upload, new infrastructure or deployment is part of design approval. A later rollout would publish compatible Worker support first and check it before the frontend.
