# Changelog

All notable changes to this project are documented here.

The format is inspired by Keep a Changelog, and this project follows semantic versioning.

## 4.15.0 - 2026-12-31

- Switch between Reports, Decision history and Official performance in the developer archive. Filters and selected versions stay in place.
- Review manager feedback before signing. The workspace and Admin export share a draft for each developer, period and sprint selection. General user PDFs exclude feedback.
- Resume the original report type and check saved sprint dates and locked scores before replacing the workspace.
- Show gaps in sprint coverage, preserve multilingual feedback in signed PDFs and avoid new versions for whitespace-only edits.
- Explain how to correct withdrawn sprint work before asking for a revision reason.

## 4.14.0 - 2026-12-31

- Verify shared Admin issuance directly from a QR code. Compare the original PDF with its registered fingerprint to check the exact file.
- Resume multi-quarter evaluations of up to 1,096 days and review open sprints before export.
- Keep the sprint list fixed while a period is locked. Reuse an active Admin session after confirming the export.
- Apply Pactap styling to the calculator and reports. Improve Admin validation, notifications, failed-save recovery and General user downloads.

## 4.13.0 - 2026-12-31

- Review the developer’s existing reports and download originals before saving. Check that the archive revision is still current.
- Keep the evaluation setup when changing developers while clearing personal inputs.
- Match equivalent numeric inputs, distinguish changed forecasts and preserve approvals across display changes.
- Reconcile historical leave using the current employee ID. Check overlap by credited day and exclude cross-period workloads from whole-sprint totals.
- Apply the same leave scope to previews and issued provisional reports. Keep unrelated incomplete drafts out of provisional validation.
- Isolate pending settings changes, verification results and downloads when signing out.

## 4.12.0 - 2026-12-31

- Replace the Admin tab with a dedicated sign-in page and console. Restrict manager feedback and holiday changes to signed-in admins.
- Add a private developer directory with employee ID reservations, profile revisions, dated employment and shared holiday lookup.
- Save shared Admin reports and structured scores before download. Retrieve identical originals and require review for changed versions.
- Support individual and cumulative provisional exports, direct full evaluations, resuming work and confirming one source for each period in trends.
- Retire fingerprint-only registration for new shared Admin exports. Preserve verification of existing signed files.

## 4.11.0 - 2026-12-30

- Lead with scores and seven charts in Analytics and PDF reports. Provisional reports include only completed, locked sprints fully inside the period.
- Let everyone export PDFs. Admin exports support fingerprint verification. Filenames use sprint numbers and the generation date in India.
- Add sprint numbers and nicknames, put assigned tickets before closed tickets, and include the 2027 holiday calendars with period-specific counts.
- Reject overlapping productive days and invalid base scores or capacity. Show gaps in Issue Persistence trends where no tickets closed.
- Skip locked sprint numbers when numbering drafts. Preserve sprint and quarter context in developer usage transfers.
- Check the release version, Worker and browser tests before publishing Pages.

## 4.10.0 - 2026-12-30

Band edge values now take the lower band, and band labels no longer share a number.

### Security

- The Worker verifies shared Admin access. Local Admin uses a separate passphrase per browser profile.
- Public settings reject developer usage files. The Worker limits request sizes, browser origins and protected request rates.
- Shared changes use serialized storage and revision checks. Existing installations require a fresh secret and [storage migration](worker/README.md).
- Updated Vite and DOMPurify to address dependency advisories.

### Changed

- **Reward bands are now exclusive of their lower edge and inclusive of their upper** (was the reverse). A value exactly on an edge takes the **lower** band: Efficiency 100% scores 1.10× (was `100%+` at 1.30×); Planned Hours 90% scores 1.50× (was 1.75×); Issue Persistence 10% scores 1.50× (was 1.00×) and 40% scores 0.30× (was −0.50×). The lowest band keeps its own bottom edge (0%).
- **"Below N" bands stop short of N.** Planned Hours `Below 30` and Efficiency `Below 70%` (was `70% and Below`) exclude their top number, so exactly 30% stays in `30-40` (0.30×, unchanged) and exactly 70% now scores in `70-80%` (0.40×, was 0.20×). Stored as `exclusiveMax` on the band and editable as **Below max** in the admin band editor.
- **Band labels now name only the values each band includes.** Planned Hours: `91-100`, `81-90`, `71-80`, `61-70`, `51-60`, `41-50`, `30-40`, `Below 30`. Efficiency: `100%+`, `91-100%`, `81-90%`, `70-80%`, `Below 70%`. Issue Persistence: `0-10%`, `11-20%`, `21-30%`, `31-40%`, `40%+`. The open-ended `100%+` and `40%+` start strictly above their number.
- Default Efficiency ranges are re-stated for the new rule (`91-100%` is above 90 up to 100, and so on), so a fractional value such as 90.5% now falls in `91-100%` (was `81-90%`).
- Saved configurations are upgraded **once** on load (`bandsVersion: 2`): the previously shipped ranges, labels and "Below N" bands are converted; anything an admin has customised is left as authored, and later edits are never rewritten.

### Fixed

- Floating-point noise can no longer move an exact edge value into the wrong band (2.4 of 6 hours is 40%, not 40.00000000000001%).

- A missing Code Quality grade earns zero for that parameter until a valid grade is selected. Missing grades and reversed sprint dates block sprint locking and PDF export.
- Settings and bulk imports check dates. Numeric strings are normalized and `exclusiveMax` must be boolean. The zero-closure row uses the configured final band label.
- Removing a sprint releases its recorded holiday. Date edits cannot strand claims. Failed writes retain the selection and report the error. The Worker checks the original date and saves a move in a single ledger write.
- Availability shows all in-period restricted holidays across years. The PDF holiday count now uses the same period filter.
- Generated sprint names avoid existing names. Evaluation and sprint inputs have associated labels.

### Testing and rollout

- See the [regression checks](docs/TESTING.md) and run `npm run test:e2e` for isolated Chromium checks against local storage and the Worker with in-memory KV.
- Roll out the Worker before the client for holiday moves. Shared mode no longer silently writes to a local ledger or uploads old browser usage. Review any legacy records before explicitly importing them.

## 4.9.3 - 2026-07-16

Clarify that reopens can reach back to earlier sprints.

### Changed

- Documented explicitly (Framework tab, sprint tooltip, README, `docs/SCORING.md`) that a **Ticket Reopened and counted in a Sprint may have been Marked Closed in this or an earlier Sprint** — QA testing can reach back and reopen a previously-closed ticket.

## 4.9.2 - 2026-07-16

Full ticket-term labels, reopen-grounds clarification, and cleanup.

### Changed

- Sprint input labels are now spelled out in full: **Efficiency** = "Tickets Marked Closed" / "Tickets Assigned"; **Issue Persistence** = "Tickets Reopened" / "Tickets Marked Closed". The two Marked-Closed inputs bind to the same value — editing either updates both.
- **Clarified who reopens tickets and why** (Framework tab, sprint tooltip, README, `docs/SCORING.md`): Tickets are **Reopened by Quality Assurance** on grounds such as failed acceptance criteria, regression bugs, unmet technical standards, or environment errors (not limited to) — on QA's own evaluation or on the recommendation of Product Management, the Engineering Team Lead, or the Engineering Manager.

### Removed

- The retired **Done tickets** field (input, `doneTickets` model field, the throughput "Done" bar, and the PDF column) — orphaned once Issue Persistence moved to Tickets Marked Closed. Throughput now shows Assigned / Marked Closed / Reopened.
- Dead `quarterEndFrom` helper (superseded by `evaluationEndFrom`) and an unused `export` (ponytail-audit follow-ups).

## 4.9.1 - 2026-07-16

Uniform ticket terminology, clearer parameter definitions, bordered report charts.

### Changed

- **Terminology** standardised across the app, PDF and docs: **Tickets Marked Closed** (by the Developer) and **Tickets Reopened** (by Quality Assurance / Product Management); every parameter is stated as measured **in this Sprint**. Efficiency and Issue Persistence explicitly share the same Marked-Closed value.
- **Parameter definitions** clarified for all four parameters in the Framework tab, the Settings formula view, sprint tooltips, README, `docs/SCORING.md`, and `CLAUDE.md` (also corrected CLAUDE.md's stale Efficiency definition and weights).
- **PDF report** analytics page: each chart is now enclosed in a bordered card with a caption band, separator rule, and even padding/gutters for clear demarcation and readability.

## 4.9.0 - 2026-07-16

Issue Persistence formula change + capacity label.

### Changed

- **Issue Persistence** is now `reopenedTickets / closedTickets * 100` (was `/ doneTickets`) — reopens against tickets *closed* in the same sprint. Zero closed still forces the worst band. Updated `scoring.js` (`zeroClosed` replaces `zeroDone`), every formula display (Framework, Settings panel, SprintCard tooltip/result, ScoreTable, PDF), and the docs (README, SCORING.md, CLAUDE.md).
- Renamed the capacity field label to **Capacity Per Developer (Hrs/Day)**.
- The Done-tickets input remains for the ticket-throughput chart but no longer affects Issue Persistence.
- Tests updated + added (`reopened / closed`, zero-closed worst band); 88 front-end tests.

## 4.8.0 - 2026-07-16

Analytics presentation polish, touch/submit validation, and charts in the PDF.

### Added

- **Performance Analytics page in the PDF** (`pdfReport.js`, shared `src/analyticsCharts.js`): four charts — score composition, achieved-vs-target, strengths radar, score contribution — rendered off-screen from the same config builders the dashboard uses, embedded 2×2. Skipped when there is no data.
- Per-chart **empty states** (`analytics.js` predicates `hasHours`/`hasTickets`/`hasActivity`/`hasAchieved`): each chart shows a clear "awaiting activity" placeholder instead of misleading zeros, a flat 100% line, or an empty donut.

### Changed

- **Analytics dashboard** unified into one padded `ChartCard` shell for every chart (including score composition), aligned headers, fixed plot heights, and a responsive grid (single column ≤ 720px). Fixes the leaking titles / uneven cards.
- **Validation** is now touch/submit-based: required fields turn red only after being touched or after pressing Lock/Export — never on load — and pressing Lock/Export reveals all missing required fields at once. Base score and Daily capacity are enforced as mandatory (block Lock).
- Chart config builders extracted to `src/analyticsCharts.js` (shared by the dashboard and PDF); the standalone `CorrelationChart.jsx` was removed.
- `computeSprintResult` gained no new fields here; charts reuse `comp`/`collab`/`done` from v4.7.0.

## 4.7.0 - 2026-07-16

Analytics dashboard, a real notification system, and per-section error resilience.

### Added

- **Analytics tab** (`components/AnalyticsView.jsx`, `analytics.js`): a developer monitoring dashboard with seven theme-aware charts across the quarter's sprints — score composition, achieved-vs-target trend, parameter trends (PH/Efficiency/Issue Persistence), a strengths radar, a score-contribution donut, hours utilization, and ticket throughput. Pure data transforms are unit-tested (`tests/analytics.test.mjs`).
- **Notification system** (`notify.jsx`): a stacked, dismissible toast system (success / error / info / warning) with per-type auto-dismiss and `aria-live`, provided via context (`useNotify`). Action feedback wired into lock/unlock, add/remove sprint, restricted-holiday, import and export.
- **Per-section error boundaries** (`Boundary` in `ErrorBoundary.jsx`) around each chart, the sprint ledger, availability, and the admin panels — a scoped Retry fallback instead of a blank app.

### Changed

- `computeSprintResult` now also returns `comp`, `collab`, and `done` (used by the utilization/throughput charts).
- Previously silent server-sync failures (config fetch, restricted-holiday ledger) now surface as non-blocking notifications.
- The score-composition chart moved from the workspace into the Analytics tab.

## 4.6.1 - 2026-07-16

Required/optional field markers and refreshed placeholders.

### Changed

- Marked the evaluation-period fields (Evaluation Start/End Date, Base score, Capacity) and Financial Quarter as **required** (`*`).
- **Employee ID is now required** and enforced before PDF export; Developer full name and Date of joining marked optional; section renamed to **Developer Details**.
- Placeholder examples refreshed to in-house conventions (Ram Sharma, ABS100).

## 4.6.0 - 2026-07-16

Evaluation period: mandatory Financial Quarter dropdown, decoupled dates, fortnightly sprints.

### Added

- **Mandatory Financial Quarter dropdown** in the Evaluation Period panel (`QuarterConfig.jsx`): Q1–Q4 for FY2026-27 onward (`fyQuarterOptions` in `utils.js`). A pure label, decoupled from the scored dates; required before the period can be locked. Moved out of Report Details; still flows to the PDF via `reportMeta.quarterLabel`.
- Test coverage for `evaluationEndFrom`, fortnightly 6-sprint division, and `fyQuarterOptions` (79 front-end tests).

### Changed

- Renamed the date inputs to **Evaluation Start Date / Evaluation End Date** — the scored window is independent of the financial quarter.
- Selecting the Evaluation Start Date auto-fills the End Date to **+84 days** (`evaluationEndFrom`, 6 fortnightly sprints); editable while unlocked.
- Sprint scaffolding is now **true fortnightly** (14-day cadence): `generateSprintPeriods` is called with an inclusive length of 15 so drafts land on the real sprint boundaries (e.g. 27 May → 10 Jun → 24 Jun …). Drafts stay editable.
- PDF report labels the metadata row **Financial Quarter** (shown alongside the evaluation-period dates).

## 4.5.0 - 2026-07-16

Durable admin data: auto-save, stranded-data recovery, and the scoring formula in-app.

### Changed

- **Config auto-saves** (`src/configStore.jsx`): every admin edit (parameters, company holidays, restricted-holiday list) persists to the shared server automatically, debounced ~1s. The manual "Publish to server" button is removed. A `dirtyRef` guard stops the on-load `GET /config` from overwriting an in-progress edit — the class of bug where saved data vanished after a reload or new deploy.
- **Employee IDs display canonically** (`canonicalEmpId` in `src/restrictedHolidays.js`): stored and shown as uppercase `ABS100` regardless of entered form (`abs 100`, `Abs100`, `aBs-100`…). Matching was already normalization-based; this makes the display consistent too. Applied in `DevUsagePanel`, `App.jsx` and `bulkIO.js` (import + export).

### Added

- **Sync indicator** in the Evaluation Parameters panel: Saving… / Saved / Offline — will retry.
- **Stranded-data recovery**: on unlock, a local ledger or config that never reached the server is pushed up once (server-empty + local-present) so it is not lost.
- **Evaluation formula** display (`SettingsPanel.jsx`): point allocation, per-parameter achievement, and the four parameter inputs, shown alongside the configured weights, bands and grades.

## 4.4.0 - 2026-07-16

Admin centre, bulk data management, and a Fortune-50 presentation pass.

### Added

- **Admin tab** (`components/AdminUnlock.jsx`, `BulkIOPanel.jsx`, `DevUsagePanel.jsx`, `HolidayManager.jsx`, `ConfigGlance.jsx`): a single passkey-gated place for evaluation parameters, the holiday calendar, bulk import/export and developer-usage management. One centralized Unlock control; read-only visitors see the rules + holidays, not the write tools.
- **Bulk JSON import/export** (`src/bulkIO.js`) for company holidays, restricted holidays and per-developer usage — `{ date, day, name }` rows, downloadable sample templates (`samples/`), strict alphanumeric Employee-ID normalization.
- **Developer restricted-holiday management** — add / edit / remove in the Admin tab; edits are all-or-nothing and sync to the server ledger.
- **Per-sprint Non-working days** breakdown (weekends + company holidays + restricted holiday) in the workspace and the PDF report.

### Changed

- Restricted holidays are an **admin-declared list, not a depletable pool** (one developer availing a day never blocks another); removed all "approved leave" wording.
- `GET /rh` on the Worker is now **passkey-gated** (it holds employee IDs + usage); the client loads the ledger on unlock. `PUT /rh` validates every entry's shape.
- **Fortune-50 presentation pass**: Inter typography, soft-UI layered elevation, restrained gradients, a consistent 24px / 20px spacing rhythm, aligned controls, Title Case section titles.
- 75 front-end tests + 14 Worker tests.

## 4.3.0 - 2026-07-15

Server-authoritative restricted-holiday quota, plus code-review hardening.

### Added

- **Worker restricted-holiday ledger** (`worker/worker.js`): `GET /rh` (public read), `POST /rh/claim` and `POST /rh/release` (passkey-gated). The Worker enforces one restricted holiday per developer per calendar year across machines — a second, different date for the same dev+year returns 409. KV-backed under key `rhLedger`; 7 new Worker tests.
- Client uses the server ledger when `VITE_CONFIG_API` is set (recording an RH becomes a passkey-gated write via `configStore.claimRh`/`releaseRh`); falls back to the per-browser ledger otherwise, and to local if the Worker lacks `/rh` (so front-end and Worker deploys need not be simultaneous).

### Changed / Fixed (from code review)

- The shared/remote config is now validated (`validateConfig`) before it is adopted, so a malformed remote `restrictedHolidayPool` can't reach render.
- The Holiday calendar rejects a date that is both a company holiday and a restricted-holiday pool entry; company-holiday dates are excluded from the restricted-holiday dropdown (no dead options).

## 4.2.0 - 2026-07-15

Admin-declared restricted-holiday pool and a multi-year holiday calendar.

### Added

- **Holiday calendar manager** (`components/HolidayManager.jsx`) with a year selector spanning 2025–2050, managing both company holidays and the restricted-holiday pool one year at a time; editing is passkey-gated, read-only otherwise.
- **Admin-declared restricted-holiday pool** (`config.restrictedHolidayPool`): named, dated optional holidays. A developer avails one per calendar year by choosing it from a dropdown on the sprint.
- **Named holidays**: company holidays carry optional names (`config.holidayNames`); restricted holidays carry pool labels — shown across the app and PDF.
- Redesigned the Availability & time-off summary into stat tiles + named holiday chips.

### Changed

- Restricted holidays are no longer free-date entry; they must come from the admin pool. Company-holiday editing moved out of the Quarter panel into the Holiday calendar manager.
- Config gains `holidayNames` and `restrictedHolidayPool` (both optional, defaulted and validated); 66 tests total.

## 4.1.0 - 2026-07-15

Restricted-holiday tracking and constructive availability reporting.

### Added

- **Restricted (optional) holidays** (`src/restrictedHolidays.js`, `SprintCard`): mark one per sprint, enforced to at most one per developer per calendar year — both within the evaluation and across quarters via a per-developer localStorage ledger keyed on Employee ID.
- **Availability & time-off summary** (`src/availability.js`, `components/AvailabilityPanel.jsx`, and a new PDF section): states company holidays, restricted leave, and the pro-rata dilution of productive hours in constructive, no-fault language.
- Community-health files for the public repository: `SECURITY.md`, `CODE_OF_CONDUCT.md`, and GitHub issue / pull-request templates.
- Tests for weekend holidays, the restricted-holiday quota ledger, and the availability summary (`tests/holidays-rh.test.mjs`); 62 tests total.

### Changed

- **Holidays** may now fall on a weekend: such dates are recorded but flagged as no-impact, since weekends are already non-working (counted once, never twice) — the previous version rejected them.
- A restricted holiday is excluded from its sprint's productive days like a company holiday: because scoring is pro-rata, the target shrinks with the time away, so approved leave never reads as underperformance.
- Refreshed `README.md`, `package.json` metadata, and the in-app **Framework** documentation to cover the above.

## 4.0.0 - 2026-07-15

Renamed to **Performance Evaluation Centre** and published as a public web app via GitHub Pages.

### Added

- In-app **Framework** tab documenting workflows, definitions, constraints, enablers, thought process, and the version history (single source of truth in `src/version.js`).
- **Config-driven scoring**: weights, reward bands, and code-quality grades are editable in-app (`SettingsPanel`), persisted to localStorage, with JSON export/import and structural validation (`configValidation.js`).
- **Configurable holidays** excluded from productive days, alongside weekends.
- **Auto-generated 14-day draft sprints** on quarter lock; evaluation-period end auto-suggested from the start date.
- **Report metadata** (developer name, employee ID, quarter, date of joining) feeding a systematic PDF report (`pdfReport.js`).
- **Error boundary**, inline validation notices, and graceful config fallbacks.
- Comprehensive edge-case test suite (`tests/edge-cases.test.mjs`); 53 tests total.
- Static-build hosting on the `gh-pages` branch (relative Vite base for subpath hosting).

### Changed

- **Efficiency** redefined as tickets closed / tickets assigned (was hours-based).
- **Weights** updated to Planned Hours 40%, Code Quality 20%, Efficiency 40%, Issue Persistence 0%.
- **Cross-quarter** sprints score proportionally: whole-sprint days drive metrics, in-quarter days drive base points; shared-boundary sprints count the boundary day once.
- **Analytics chart** rebuilt as a per-sprint score-composition view with a base-target line.
- UI redesigned toward a minimalist, Fortune-50 aesthetic; PDF report upgraded to a systematic, restrained layout.

### Fixed

- Sprints with no hours and no tickets now score zero (the default grade no longer awards free points); zero assigned tickets earn no efficiency credit.
- Local-time date parsing (no timezone day-shift); PDF text sanitized for the built-in Latin-1 font.
- Locked-snapshot leaks, negative remaining days, empty-band crashes, and NaN-on-import all resolved.

## 3.1.0 - 2026-05-12

### Added

- Professional repository documentation set in `docs/`.
- Contributor guide and git workflow documentation.
- Pull request template for consistent review handoff.
- Node-based scoring and utility tests.
- `npm run test` and `npm run check` scripts.

### Changed

- README rewritten as a production-grade project overview.
- Package description normalized to ASCII text.
- Sprint locking now snapshots computed results so locked sprint scores remain immutable.
- Dashboard rebuilt as a Fortune 500-style operational layout (topbar, portfolio KPI panel, sprint ledger, insight grid).
- `src/App.css` restructured into a complete enterprise design system with responsive breakpoints.
- Sprint factory replaced inline `EMPTY_SPRINT` with `createSprint()`, adding a stable `id` and a `lockedResult` snapshot field.

### Verified

- Scoring tests cover working-day counting, band lookup, weighted scoring, zero-done behavior, and quarterly aggregation.
