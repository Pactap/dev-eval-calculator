# Developer directory and evaluation history

**Decision review · 30 December 2026 · Proposed, not implemented**

Use one developer history, one plan per evaluation and one confirmed result per period. Save the exact issued document and the structured sprint data. A download, a signature and an official decision each answer a different question.

This review tests assumptions in the [archive design](2026-12-30-developer-report-archive-design.md) and [two entry workflows](2026-12-30-sprint-history-evaluation.md) against the current 4.11.0 working tree. The proposals below resolve conflicts for consideration. They do not change existing approvals. Four reviewers covered identity and lifecycle, report revisions, scoring and fairness, and operations. The register contains 111 proposed acceptance scenarios. It is a design checklist, not a record of 111 passing tests.

## Decisions before building

| Conflict or dead end | Recommendation | Why |
| --- | --- | --- |
| An employee ID is the visible identifier but a typo must be fixable | Keep a permanent internal person key. Require one canonical employee ID and reserve retired aliases. | History survives corrected IDs, name changes and rehires. Never transfer by name or email. |
| A full report can be generated with open work while the sprint route expects complete work | Save unfinished reports as drafts. Apply one finalization rule across all routes. | Direct entry must not turn missing work into a confirmed zero or bypass a missing sprint. |
| One official full PDF versus a complete set of official sprints | Allow Admin to explicitly confirm either source as the sole period result. A PDF is optional for the second route, subject to owner approval. | There is one point in the trend even when both representations exist. Six approvals do not publish a period automatically. |
| A changed note and changed work can both produce a new PDF | Keep work revisions, document versions and decisions separate. | A note can change without giving a sprint extra credit. The same score can conceal different work. |
| Old records were assigned to the wrong person | Withdraw affected results immediately. Restrict the originals, identify dependent reports and reissue under the correct person after review. | An ordinary correction can wait for approval. A known misassignment should not keep contributing. |
| Joining date is currently printed only | Propose prorating by eligible employment days, with recorded service intervals and the original company daily rate. Apply only after agreeing the policy. | Someone joining halfway through the period should not acquire unexplained zeroes for earlier days. |
| The settings passkey would also open personnel files | Confirm staff entitled to read and approve evaluations. Require named sign-in before rollout if individual accountability or separate reviewer permissions are needed. | A shared credential establishes access to a role. It cannot identify the individual exercising it. |

## How to maintain the listing

**Admin → Developers** is the single authoritative listing. An authorized Admin can search, add, review a potential duplicate, edit with effective dates, deactivate, reactivate and correct a record. Show current assignment and profile history separately from the evaluation archive. Search by employee ID or name. Use email only as an additional private disambiguator. Show active people by default and provide a visible way to find inactive or pending records.

| Field | Proposed policy for activation | History and use |
| --- | --- | --- |
| First name | Required. Preserve chosen spelling, spaces, punctuation and script. | Combine with last name for display. Never use as a key. |
| Last name | Required unless a single-name exception is explicitly selected. | Do not invent a surname or require a placeholder. Preserve exact printed forms. |
| Employee ID | Required text. Preserve leading zeros, preview the canonical ID, and check active, inactive and retired IDs for conflicts. | Visible lookup identifier. Correction needs a reason and a reviewed remap. Keep the original visible on issued files. |
| Email ID | Required work email. Validate format, check duplicate active use and accommodate a reviewed mailbox exception if policy allows. | Private contact and disambiguation only. Exclude from public settings, filenames, charts and PDFs by default. No automatic mail. |
| Designation | Required. Select a controlled designation and its effective date. | Record role changes over time. Flag a mid-period change. Never silently change the scoring formula because a role changed. |
| Date of joining | Required valid calendar date. Future joiners remain pending. | First employment interval begins here. A return starts a new interval. A correction shows the evaluations it would affect. |

Keep the internal record key, state, effective dates, revision and decision history system-managed. An end date is captured when ending employment, not required for active people. Distinguish deactivating an erroneous or duplicate listing from actually ending a person's employment.

### Operating routine

1. **Onboard.** Search all states first. Add the six fields, preview the normalized ID, check possible duplicates, and resolve any older usage records before activating. Never infer a person from holiday data.
2. **Select.** After Admin unlock, show one keyboard-searchable dropdown such as “Asha Rao · ABS104 · Developer”. Populate linked read-only values together. Use the same selection for holiday usage. Keep the public unsigned form independent.
3. **Maintain.** A promotion or name change records what changed and when. Correcting a typo preserves the ID trail. Check stale edits before saving. Start with manual entry. An optional later bulk importer must preview, validate and reconcile changes rather than replace the whole list.
4. **Leave or return.** Hide inactive people from new work. Keep a controlled route to correct prior periods. A returning person keeps existing history and any consumed calendar-year entitlement. Resolve a conflicting new ID or email before reactivation.
5. **Review.** Before each evaluation cycle reconcile duplicate candidates, unmatched legacy claims, pending hires, inactive people with open work and obsolete designations. Review access and retention separately. Record exceptions and their resolution.

## One result across all workflows

| Entry route | Evidence retained | Approval |
| --- | --- | --- |
| One sprint at a time | Individual frozen sprint revisions and signed provisional PDFs | Admin approves each sprint and explicitly confirms the complete set for the period, if that policy is chosen. |
| Progress to date | The exact chosen revisions in that snapshot | No additional credit. Underlying work can be reviewed separately. |
| All at once | Per-sprint observations and the full original | One explicit confirmation of reviewed rows and the full result. No need to create six individual PDFs. |
| Hybrid | Existing chosen revisions plus new or corrected rows | Same completeness and comparison checks. Do not duplicate pre-existing work. |

At finalization verify the selected person, active plan revision, exact counted dates, positive allocation, elapsed work, reviewed inputs, exclusion reasons and compatible scoring basis together. Recheck any competing selection at save time. An incomplete or early report can be issued as a draft but cannot enter official trends. Every expected slot must be either accounted for or explicitly excluded for a legitimate reason. Six files alone prove nothing.

**Correction example.** Sprint 003 v1 feeds a confirmed period. Saving v2 does not change the trend. Approving corrected work flags the period for review and identifies the difference. Only a confirmed replacement changes the selected result. Withdrawal leaves a visible gap. If v1 belonged to the wrong employee, remove its effect immediately and review every dependent report.

## What the current calculator demonstrated

The following checks used synthetic data and existing functions, without creating real employee records. They are evidence about today's behavior, not tests of a future Cloudflare archive.

| Check | Observed outcome | Implication |
| --- | --- | --- |
| IDs and legacy keys | ABS-001, abs 001 and ABS001 collapse to ABS001. ABS1 is distinct. Name-only alex and ID ALEX share a lookup key. | Preserve leading zeros and reconcile ambiguous records manually. |
| Same-day usage import | The second row replaced the first row’s sprint label for the same normalized employee and date. | Show field-level conflicts before accepting a transfer. |
| PDF name and range | The current text sanitizer changed अनया शर्मा to question marks. Selections 001 + 003 and 001–003 produced the same suggested filename. | Test rendered names and distinguish original files with report IDs. |
| Locked blank | A locked blank with a positive base passed the current date and lock filter. | Require explicit zero-work confirmation before official use. |
| Six-sprint parity | 6 April–29 June 2026 yielded 61 distinct weekdays, or 66 if counted independently. Direct and serialized rows each earned 83.6262295 out of 90. Rounded row sums gave 83.62 instead of 83.63. | Keep the original plan and full precision. This example did not exercise separate UI sessions. |
| Changed company calendar | A frozen 45-point half plus 40 after the rate changed yielded 85 allocated points. A consistent recalculation yielded 90. | A later holiday can affect all slots, even those with unchanged dates. |
| Remaining days and forecast | At 60 eligible days out of 61 company days, the allocation was 88.52. The sample earned 67.28, yet the current forecast projected 68.40. | Measure remaining eligible work independently of the target and stop forecasting once complete. |

## Interpreting performance

Use official results only. Show the selected source, earned points, allocated base, nominal target and eligible days for each period. Compare attainment in percentage points. Combine compatible periods by dividing total earned by total allocated. A 10/10 period and a 45/90 period together yield 55%, not 75%. For different weight, grade or capacity regimes, keep both original scores visible with a comparability warning. Show current progress separately and never treat missing, excluded or withdrawn periods as poor performance.

## Acceptance register

**P0** protects identity, confidentiality or the integrity of a confirmed result. **P1** covers reliability, usability and lifecycle behavior to resolve before routine use. **P2** applies only if bulk directory import is added. Priorities describe the proposed requirement, not a verified production incident. Each row gives a condition to arrange and what the reviewer should observe.

### Developer identity and profile

Review reference · src/restrictedHolidays.js 38–55 · src/utils.js 242–251 · src/pdfReport.js 34–39 and 87–99

| ID | Priority | Case | Expected outcome or test |
| --- | --- | --- | --- |
| ID-01 | P0 | Two developers share a full name | Create two Asha Raos with different IDs. Search by either name. Show both with ID, designation and masked work email. Require a deliberate choice, even if only one matches the typed text. |
| ID-02 | P0 | ID formats collide | Enter ABS-001, abs 001 and ABS001. Show the same canonical ID and refuse a second record. Preserve leading zeros so ABS1 stays distinct. Check inactive and retired IDs too. |
| ID-03 | P0 | Unsupported ID characters disappear | Submit an ID containing unsupported glyphs, only separators or an invisible character. Reject before normalization. Never silently turn it into another ID. Accept text IDs only. |
| ID-04 | P0 | A typo is found after a signed review | Use a restricted correction action with a reason and collision check. Keep the same internal person, reserve the old ID and preserve earlier PDFs, decisions and holiday usage. |
| ID-05 | P0 | An old employee number is reassigned | Block automatic reuse, even for an inactive employee. If HR reuses numbers, require a separate reviewed identity mapping before onboarding. Never transfer history by matching ID alone. |
| ID-06 | P0 | Two records may represent one person | Freeze ambiguous changes. Show affected reports, approvals and claims. Keep records separate until an authorized reconciliation resolves conflicting dates and quotas. Never merge on email or name. |
| ID-07 | P1 | One name, compound name or non-Latin script | Allow a documented single-name exception to last name. Preserve accents, apostrophes, hyphens and multiple given names. Verify search and signed output for O’Neil and अनया शर्मा with a font that renders them. |
| ID-08 | P1 | Long or similar names truncate | Keep employee ID visible even when a label wraps or clips. The detail and confirmation views must reveal the complete name. Test a narrow screen and long designation. |
| ID-09 | P1 | Work email changes or is recycled | Validate one trimmed address under the employer’s email policy. Preserve dots and plus tags. Flag duplicate active addresses and require review on reactivation. Editing email never relinks past work. |
| ID-10 | P1 | Last name or role changes later | Effective-date designation changes. Keep the original printed profile. Show current details separately. A promotion spanning a period gets a visible marker without rewriting past grades. |
| ID-11 | P1 | Invalid or missing profile fields | Missing required values, invalid joining dates or blank designation prevent activation. Accept a valid leap day. Keep incomplete records pending and explain how to complete them. |
| ID-12 | P1 | Designation vocabulary drifts | Use an Admin-maintained designation list. Renaming a label or retiring a designation leaves historic snapshots readable. Prevent selecting retired roles for new assignments. |

### Employment, onboarding and migration

Review reference · src/components/DevUsagePanel.jsx 23–54 · src/bulkIO.js 84–164 · src/App.jsx 117–119

| ID | Priority | Case | Expected outcome or test |
| --- | --- | --- | --- |
| HR-01 | P0 | Legacy name resembles an employee ID | Resolve name-only key alex separately from employee ALEX. Require manual linking, never uppercase the fallback into a claimed employee number or create a developer from holiday text. |
| HR-02 | P0 | Conflicting historical holiday rows | Group records by person and calendar year before applying any migration. A different date or different context for the same date must appear in a reconciliation queue. Never silently use the last row. |
| HR-03 | P0 | Rehire after a gap | Verify identity, retain one history for the same person and add a new employment interval. Do not count the gap as zero performance or reset the same calendar year’s holiday entitlement. |
| HR-04 | P0 | Mid-sprint join or departure | Under the proposed proration policy, intersect the work dates with the employment interval. Collect only work attributable to that interval. Show adjusted days and allocation before approval. |
| HR-05 | P1 | Future hire or unknown joining date | A future hire stays pending until the start date in India. Mark an unknown historical date for review. Never invent 1 January or today. Exclude unconfirmed periods from official use. |
| HR-06 | P1 | Backdated HR correction | Preview affected slots and confirmed periods before saving a joining date or exit correction. Flag affected results for review without silently changing dates in issued documents. |
| HR-07 | P1 | Employee deactivated with incomplete work | Hide from new assignments but retain history and a controlled path to finish or correct work inside the prior employment interval. Do not require false reactivation. |
| HR-08 | P1 | Old PDF exists without assessment data | An existing fingerprint may still verify. Show that an original or structured inputs are unavailable. Do not generate artificial historical scores from a filename, digest or inferred identity. |
| HR-09 | P2 | Future bulk import coerces IDs and dates | Use a dedicated directory template if import is approved. Reject ambiguous dates, formulas, duplicate headers and numeric IDs that have lost zeros. Do not reuse the usage-ledger importer. |
| HR-10 | P2 | Partial or repeated import replaces the directory | Preview creates, updates, unchanged records and conflicts. Require an explicit checked apply. A repeated file causes no new people, missing rows never deactivate staff and a stale preview must refresh. |

### Workspace and Admin sessions

Review reference · src/App.jsx 179–200, 266–340 and 465–490 · src/configStore.jsx 54–76 · src/components/DevUsagePanel.jsx

| ID | Priority | Case | Expected outcome or test |
| --- | --- | --- | --- |
| WS-01 | P0 | Directory is empty or failed to load | Differentiate no records from unavailable. Allow adding the first developer without losing an evaluation. During an outage retain the draft and disable Admin issue instead of accepting free text. |
| WS-02 | P0 | Manual public draft enters Admin mode | Require explicit selection. Name conflict despite matching ID requires review. An ID-less draft needs confirmed assignment. A different ID starts a clean evaluation after warning. |
| WS-03 | P0 | Change developer after entering work | Cancel preserves the original. Start fresh keeps only the approved calendar template. Clear prior hours, grades, locks, notes, restricted selections and identity. Never release a stored claim implicitly. |
| WS-04 | P0 | Two tabs edit different developers | Separate each draft by developer and evaluation. A late response for A cannot update B. Always show the active name, ID, evaluation dates and scope at save and confirmation. |
| WS-05 | P0 | Changing the period reuses old notes | Enter manager notes for sprint 3, change to another sprint or another period, then switch back. Notes belong to one developer, evaluation, report type and exact coverage only. |
| WS-06 | P0 | Lock or credential rejection during a save | Clear private views and cancel pending downloads. An old reply must not repopulate the next session. A completed save remains in history. A temporary outage preserves the unsaved draft. |
| WS-07 | P0 | Directory edited while report is open | Recheck profile revision and status just before storing. If a name, role or employment interval changed, refresh and compare. Reject silent reassignment or an outdated download. |
| WS-08 | P1 | Reload during a review | Recover saved revisions through history. Warn on unsaved work before deliberate navigation. Never advertise an unsaved draft as archived or leak it through persistent public browser state. |
| WS-09 | P1 | Searching a long directory | Search by name or ID, support keyboard navigation and explicit selection, and indicate loading, no results and inactive matches. Never preselect the first row or lose selection on page change. |
| WS-10 | P1 | Holiday administration bypasses selection | Use the same private directory for new usage entries, corrections and sprint claims. Isolate legacy records needing review. A separate free-text Admin screen must not create a second identity. |

### Sprint plan and time boundaries

Review reference · src/constants.js 74–94 · src/utils.js 170–223 · src/App.jsx 342–393 · src/scoring.js 5–33

| ID | Priority | Case | Expected outcome or test |
| --- | --- | --- | --- |
| PL-01 | P0 | Six files cover five slots | Save two revisions of sprint 3 and omit sprint 4. Show five of six accounted for. One approved revision per planned slot, no approval based on file count. |
| PL-02 | P0 | Second sprint entered before the first | Use the stored plan to assign the shared endpoint to the earlier slot. Loading a single row, reversing entry order or reopening a session must not change productive days. |
| PL-03 | P0 | Nickname, display number or row order changes | Rename or renumber a sprint after issuance. A stable slot ID survives and no duplicate work appears. Preserve historical labels on old reports. Never persist a page-local counter as a permanent key. |
| PL-04 | P0 | Overlap and gap cancel numerically | Repeat one Tuesday while omitting a different Wednesday. Day counts may match. Compare exact eligible dates and require each exactly once, across nonadjacent slots too. |
| PL-05 | P0 | Sprints split, merged or removed after approval | Version the plan, map old and new slot boundaries explicitly and flag affected approvals. Recheck adjacent date ownership. Do not leave an orphaned claim or drop an issued revision. |
| PL-06 | P0 | Sprint entirely outside evaluation | Positive whole-sprint capacity with zero in-period allocation cannot satisfy any slot. Show dates and the required correction. Keep out of official totals. |
| PL-07 | P0 | Boundary-spanning sprint | Single-sprint provisional remains ineligible. After its actual end, permit the full-report path with frozen whole-sprint inputs and distinct prorated dates. Do not duplicate whole-sprint volumes across periods. |
| PL-08 | P1 | India midnight rollover | A sprint ending today is pending until tomorrow in India. Test a second browser time zone, a tab left open overnight and an incorrect computer clock. Recheck eligibility against server time before issue. |
| PL-09 | P1 | Fiscal quarter label repeats | Q1 in different years stays separate. A changed label does not create another evaluation for the same dates. Show dates and fiscal year in every period selector. |
| PL-10 | P1 | Calendar windows are not always six sprints | Validate one, six, seven and shortened final windows. Never assume six or treat an 84-day interval with both endpoints included as exactly 84 counted dates. |
| PL-11 | P1 | Weekend-only or zero-eligible slot | Mark an explicit exclusion and reason. No bogus zero-score PDF is needed to close it. A period with no eligible work has no performance rating. |
| PL-12 | P1 | Employment ends before the plan ends | Close or revise the plan to the eligible interval with an auditable reason. Do not wait forever for an ineligible future slot. Retain the original calendar. |

### Holiday and scoring consistency

Review reference · src/App.jsx 196–199 and 342–393 · src/scoring.js 35–104 · src/reportInsights.js 11–50 · docs/SCORING.md

| ID | Priority | Case | Expected outcome or test |
| --- | --- | --- | --- |
| CAL-01 | P0 | Company holiday added after one sprint locks | For ten weekdays and target 90, lock five at 45. Removing a later day changes the rate for every row. Never accept the mixed allocation of 85. Retain the frozen plan or deliberately reconcile all nine days to 90. |
| CAL-02 | P0 | Two holidays swap with the same count | Compare actual credited date sets and calendars, not totals alone. Identify affected frozen rows and preserve original exclusions until revised. |
| CAL-03 | P0 | Restricted leave mistaken for missing work | With 61 company days and one valid restricted day, show coverage 60/60 and allocation 88.52 out of a target of 90. No phantom remaining day or forecast after completion. |
| CAL-04 | P0 | Same leave claimed twice across evaluations | Use one annual entitlement per person and calendar year. Reopening an existing claim must not spend it again. Reject a second different date unless explicitly moving the first. |
| CAL-05 | P0 | Restricted day becomes company leave | Never deduct twice. Require a reviewed release or reclassification of the old claim. Recheck affected periods and annual entitlement, preserving frozen evidence. |
| CAL-06 | P0 | Inputs left untouched | A locked blank row with the default grade is not evidence of measured zero. Require explicit work confirmation and grade selection where applicable. A deliberately confirmed zero retains its allocation. |
| CAL-07 | P0 | Different rules used by saved and direct rows | Snapshot the rules, denominator, bands, grade, weights, exclusions, capacity and scoring version before first lock. Reject silent mixing. Offer keep original or preview a full re-evaluation. |
| CAL-08 | P0 | Invalid quantities or weight totals | Reject malformed, nonfinite or negative inputs and fractional ticket counts. Require positive base and capacity, valid grade definitions and weights totaling 100% before official use. |
| CAL-09 | P1 | Two calendar years inside one sprint | The row currently holds a single restricted date. Support one valid claim for each year using a list, or require an explicit split with no loss of work. Never silently discard the second date. |
| CAL-10 | P1 | Historical claim changed elsewhere | A direct ledger correction must flag linked drafts or selections for review. Preserve the issued record. A stale edit cannot release another employee’s corrected claim. |
| CAL-11 | P1 | Band boundary or unbounded maximum after reload | Round-trip thresholds, exact edges, inclusive rules and unbounded endpoints through storage. Serialized values must preserve the exact multiplier and result. |
| CAL-12 | P1 | Valid unusual measurements | Test 120% utilization, more closures than assignments, more reopen events than closures and negative scores. Flag unusual inputs for confirmation without clipping valid observations or changing scoring rules. |

### Document types, duplicates and revisions

Review reference · src/App.jsx 465–540 · src/pdfReport.js 34–39 · worker/storage.js 47–72

| ID | Priority | Case | Expected outcome or test |
| --- | --- | --- | --- |
| RP-01 | P0 | One eligible sprint, two report intents | Explicitly select Individual sprint or Progress to date. Even with identical coverage, the purposes differ. Only one underlying work revision contributes. |
| RP-02 | P0 | Cumulative reports are added together | Six successive progress reports reference 21 rows. The official history must contain at most six counted sprint slots for this plan. |
| RP-03 | P0 | Missing middle sprint has same filename | Compare slots 001 and 003 against 001–003. Show a coverage list including the gap. Distinguish versions with a report ID and version in downloads and never key storage by filename. |
| RP-04 | P0 | Same report generated tomorrow | Exclude generated timestamp, incidental PDF metadata and random IDs from content comparison. Offer the existing original. Preserve its original date and verification bytes. |
| RP-05 | P0 | Two Admins export the same content | Atomically accept one original. Both clients must receive that exact stored file, even when independently rendered PDFs have different bytes. |
| RP-06 | P0 | Server saves but connection fails | Retry the same operation against the same content. Return the committed record if present. Changed inputs require a new operation. Do not create an extra signature or approval. |
| RP-07 | P0 | Same score but different evidence | An edit to hours, grade, counts, date ownership or rules that leaves total points unchanged still creates a reviewable work revision. Show the field differences. |
| RP-08 | P1 | Only the comments or printed identity changed | Create a document version for meaningful printed changes. Keep the same scored work, one trend observation and no automatic disclosure of prior notes. |
| RP-09 | P1 | Previously saved version matches after corrections | Returning to v1 inputs offers the v1 file and shows v2 as current. Reuse never silently reactivates superseded or withdrawn work. |
| RP-10 | P1 | Timestamp changes a printed outlook | Re-evaluate whether eligibility or warnings changed. A different outlook merits a labelled document revision. Pure time passing without content change does not. |
| RP-11 | P1 | Only cumulative PDFs exist | Allow review of their stored per-sprint observations. Select explicit slot revisions for approval or missing single-sprint issue. Never extract scores from PDF text. |
| RP-12 | P1 | Generated report after a template upgrade | A cosmetic change alone does not count as new work. Provide a labelled reissue only if needed, preserving original bytes, dates and scoring revisions. |

### Approval, correction and withdrawal

Review reference · Archive proposal, Official history · Sprint history evaluation, Counting rules · src/App.jsx 483–540

| ID | Priority | Case | Expected outcome or test |
| --- | --- | --- | --- |
| AP-01 | P0 | Direct full report bypasses missing work | Use one approval gate for all routes. Five reviewed sprints plus a blank, open, future or outside row cannot become a final period result. Archive an explicitly marked draft without promoting it. |
| AP-02 | P0 | All six sprint observations approved | Show ready for period review. With explicit Admin confirmation, select the exact six revisions as one period result. Do not require a new PDF just to compute a trend, subject to owner approval. |
| AP-03 | P0 | Complete set and full PDF agree | Compare the source revisions and calculation basis. Link equivalent evidence to one period result. Do not create a second time-series point. |
| AP-04 | P0 | Direct full disagrees with an approved sprint | Show side-by-side differences. Resolve the differing slot explicitly before promotion. Preserve the previous official revision and rationale. The period and its drill-down must agree. |
| AP-05 | P0 | Four saved sprints plus two new rows | Resume from the four chosen revisions. Reconfirm changed inputs only. Do not reclaim leave, duplicate earlier entries or silently replace them with the most recent drafts. |
| AP-06 | P0 | Two Admins approve different versions | Validate profile, plan, current selections, dependent slot versions and credited dates in the same commit. Only one wins. The second gets a refreshed comparison. |
| AP-07 | P0 | Two periods claim the same employee day | Check across all confirmed periods for the person, not just identical labels or dates. Block the conflicting selection, identify shared days and offer a reviewed correction. |
| AP-08 | P0 | Correction saved but not approved | Keep the official selection unchanged. When corrected work is approved, mark dependent periods for review without silently changing an old trend. Require a reason to replace an official selection. |
| AP-09 | P0 | Report actually belongs to another person | Withdraw the misassigned evidence from use immediately. Suspend all dependent official results, quarantine private originals and require reissue for the correct person. Never transfer a signed file or reassign a claim automatically. |
| AP-10 | P0 | Official report withdrawn | Remove the affected observation from the active trend and show why. No automatic fallback to an older full report or approved sprint set. Require a new explicit selection. |
| AP-11 | P0 | Partial retraction affects multiple reports | Follow links to progress snapshots, direct full reports and adjacent evaluations that reuse the work. Affected periods require review. Other employees and unrelated periods stay unchanged. |
| AP-12 | P1 | Inactive person needs a historical correction | Allow a reasoned, dated correction to an existing evaluation under the original employment interval. Do not reopen the person for unrelated new reports. |
| AP-13 | P1 | Verification confused with approval | A previously issued file may verify after supersession. Public output states only that the bytes match a recorded document. Keep official status and withdrawal reasons private. |

### Trend integrity and interpretation

Review reference · src/analytics.js 8–79 · src/reportInsights.js 11–50 · src/scoring.js 35–104

| ID | Priority | Case | Expected outcome or test |
| --- | --- | --- | --- |
| AN-01 | P0 | Same evaluation entered three ways | For one frozen plan and identical observations compare all metrics, dates, leave, unrounded points and report coverage through direct, individual and hybrid flows. Any difference blocks official comparison. |
| AN-02 | P0 | Rounding changes the combined score | Use unrounded frozen inputs and outputs. Round only for presentation. The six-row example must give 83.63 when aggregated, even though the displayed rows sum to 83.62. |
| AN-03 | P0 | Combined periods have unequal allocations | 10/10 and 45/90 combine to 55/100, or 55%. An unweighted 75% is wrong for overall attainment. Show denominators and give each period its own result. |
| AN-04 | P0 | Mismatched rules or roles undermine comparison | Display issued results and mark changes in active weights, formulas, capacity, grade scales or role. Suppress pooled results where rules are incompatible. Do not infer personal decline from a promotion. |
| AN-05 | P0 | A missing period becomes a zero | Distinguish no planned evaluation, not employed, pending, withdrawn, on leave, no eligible work and confirmed zero. Gaps must not count against the developer. |
| AN-06 | P0 | Incomplete period displays like a final | Separate the progress panel from confirmed results. Show actual eligible-day coverage, slot count and dates. Never let a partial quarter enter a full-period average. |
| AN-07 | P0 | Raw counts straddle two periods | One work revision can have two disjoint credited date slices. Use prorated scores, but count whole-sprint hours, ticket totals and grades only once or exclude with a warning where attribution is impossible. |
| AN-08 | P1 | Rates averaged across unequal workloads | Closures of 1/1 and 5/10 combine to 6/11. Sum numerators and denominators first. Use the same discipline for hours, reopened events and allocated points. |
| AN-09 | P1 | Zero denominator | No assignments, no closed tickets, no capacity or zero base means an unavailable measured rate. Keep the scoring rule separate from the displayed measurement. |
| AN-10 | P1 | Forecast continues after completion | A completed evaluation with fewer available days shows the actual result and zero remaining eligible days. Distinguish the nominal quarter target from the allocated base. |
| AN-11 | P1 | Performance is above target or negative | Render 120% and negative numbers accurately. Preserve uncapped utilization as a measurement and identify the separate cap used by scoring. |
| AN-12 | P1 | Too few observations or uneven coverage | One result is a baseline. Two allow a change in percentage points. Show sample count and coverage before making consistency claims. Do not bridge gaps silently. |
| AN-13 | P1 | A revised decision changes a prior chart | Allow a reviewer to reconstruct the originally selected revisions and the latest official result. A historical decision must still reference the same issued data after later changes. |
| AN-14 | P1 | Reopen event is read as individual ticket failure | A reopen can relate to earlier work. Label it as a ratio of recorded events. Never infer unique defects, personal causation or a count of unique tickets from aggregate counts alone. |

### Privacy, continuity and usability

Review reference · src/configStore.jsx 54–76 and 132–165 · worker/worker.js 67–115 · worker/storage.js 5–74 · worker/wrangler.toml

| ID | Priority | Case | Expected outcome or test |
| --- | --- | --- | --- |
| OP-01 | P0 | Settings access implies personnel access | Before shared rollout decide which people may manage profiles, view files, approve, withdraw and export. If these groups differ, require separate permissions. A shared passkey cannot prove which person approved. |
| OP-02 | P0 | Public verification or settings exposes private details | Keep directory, PDF bytes, email, notes, evaluation history and decisions out of public settings and verification. Verify the signed copy privately and restrict access to history and downloads on every request. |
| OP-03 | P0 | Public draft and private Admin data mix | Signing or loading archived data must not carry a private identity or notes into a later public session. A shared outage must not downgrade to local Admin or unsigned issue without clear user intent. |
| OP-04 | P0 | Save interrupted midway | Test interruption before and after file, evidence, index, signature and decision writes. A visible successful report has all its records. Pending failures can be resumed or cleaned without false signed downloads. |
| OP-05 | P0 | Browser download fails after successful save | Distinguish saved from downloaded. Offer download from history with the original filename and bytes. No duplicate entry or change to official status. |
| OP-06 | P0 | Rollback to older client or storage handler | Old clients must refresh if they cannot meet archive requirements. During a mixed rollout pause unsupported issuance. Retain old signature verification and prevent new unarchived signing. |
| OP-07 | P0 | Restored archive is older than surrounding data | Rehearse a restore with synthetic reports, identities, signatures, key pairs, holiday records and selections. Reconcile later decisions, prevent stale writes and flag missing files before reopening. |
| OP-08 | P0 | File is missing or corrupted | Distinguish unavailable original, failed integrity check and withdrawn status. Quarantine mismatches and offer recovery. Never recreate an original from today’s rules. |
| OP-09 | P0 | Shared computer retains a private view | On lock, clear private selection, notifications, files in memory and history views in sibling tabs of the same session. Test Back and page restoration. Explain that files already downloaded remain on disk. |
| OP-10 | P1 | Office-wide request limit hit | Debounce search, paginate without loading PDFs, batch requests and honor retry timing. Preserve the active draft during throttling and distinguish it from credential rejection. |
| OP-11 | P1 | Archive nears capacity | Track files, versions, bytes and remaining headroom. Set a tested file limit, alert before exhaustion and preserve reads and unrelated operations while new uploads are paused. |
| OP-12 | P1 | Administrator needs an audit trail | Record timestamp, operation, reason, selected revision and actor where known, including corrections and downloads. Do not log credentials, whole PDF bodies, contact details or feedback. |
| OP-13 | P1 | Retention or offboarding request | Agree retention and authorized disposal across files, structured data, feedback, verification receipts and backups. Deactivation alone does not delete a person. Prevent an old restore from silently reviving removed records. |
| OP-14 | P1 | Older record meets a new schema | Version the scoring, data and content-comparison formats. Test reading old records, unbounded bands and renamed fields. Unsupported versions need a clear review path, never an assumed conversion. |
| OP-15 | P1 | Keyboard or small-screen review | Make selection, validation, comparison, cancel, approval and download keyboard accessible. Give repeated controls distinct labels, restore focus after dialogs and provide chart values in readable tables. |
| OP-16 | P1 | Admin interrupted or handed over | Distinguish unsaved local edits, archived drafts, pending reviews and official revisions. Another authorized reviewer can continue from a saved revision without recreating it or silently approving it. |
