# Frontend guide

`App.jsx` owns the evaluation and the selected view. The top bar shows an India Standard Time clock, three tabs, Admin sign-in and the theme control. Switching tabs keeps current sprint inputs and lock snapshots. Reloading clears them, so export the report before leaving the page.

## Workspace

| Component | Behavior |
| --- | --- |
| `QuarterConfig` | Select a financial quarter, enter dates and adjust the 90-point base or 6-hour daily capacity. The suggested end is 84 days after the start. Clear a manual end date to resume suggestions on the next start change. Locking an untouched period generates drafts every 14 days. |
| `ReportDetails` and `ConfigGlance` | Enter the Employee ID before recording holiday usage. Name and joining date are optional. Active rules shows calendar totals for the selected dates or the current year in India before dates are set. It distinguishes weekday company holidays and eligible restricted choices from all listed dates. |
| `SprintCard` | Edit the number (001–999), optional nickname, dates and metrics. Changing the first number renumbers following open rows without changing locked rows. The previous sprint owns an identical boundary date. The card explains days outside the evaluation and lists weekends, company holidays and the selected restricted day. |
| `MetricSection`, `Pill` and `Tip` | Efficiency lists Tickets Assigned before Tickets Marked Closed. The two Tickets Marked Closed inputs edit the same value. |
| `ScoreTable` | For productive sprints, show each allocation, band or grade, multiplier and achieved amount. Inactive sprints earn zero. Zero closures use the configured final Issue Persistence band. |
| `AvailabilityPanel` and `QuarterlySummary` | Review in-period holidays, time off, achieved points and remaining allocation. A period spanning calendar years can show multiple restricted holidays. |

Enter one to three digits after the fixed Sprint prefix. Short entries are padded with zeros on Enter or when leaving the field. Duplicate numbers and sequences past 999 are rejected. Changing a later number affects only that row. Nicknames appear in the summary and report. Chart axes and holiday claims use the numbered sprint label.

The period lock fixes the sprint list. Unlock the period before adding or removing rows. Existing unlocked sprints stay editable. Sprint dates are controlled by the parent. A reversed range or missing grade blocks that sprint's lock and full report export. A missing grade earns zero Code Quality points until a current grade is selected. Locked scores stay frozen until the reviewer unlocks the sprint.

Choose a declared restricted holiday on a productive day owned by the sprint. Clear it before moving that day outside the sprint. Removing the sprint releases a tracked entry. Local and shared changes require Admin access. During a write the affected controls are disabled, and a rejected write leaves the existing selection visible.

## Reports

Both reports require an Employee ID and a period with productive days. Wait for pending holiday changes to finish.

Open **Workspace → Reports**, choose the report type, then select **Export PDF**.

- **Full evaluation** uses the full evaluation, including open results. At least one sprint needs productive days.
- **Provisional** includes only locked sprints with productive days entirely inside the evaluation dates and ending before today in India. A sprint ending today becomes eligible tomorrow. A lock taken before setting the period can have a zero base. After changing the period, unlock and re-lock partial or zero-base sprints to recalculate them before export. At least one must qualify. Unfinished drafts can stay open.

The filename uses the included sprint numbers in report order and the generation date in India Standard Time, for example `Dev-Eval-Report-Sprints-001-006-2026-12-30.pdf`. A single sprint uses `Sprint-001`. The developer name is included when supplied. Provisional reports include `Provisional` in the filename and page headers.

Review data warnings before export. Choose **Export PDF → Admin** to review **Manager feedback** before signing. In shared mode, select the developer from the directory. In local mode, enter the employee ID manually. Admins can also edit the same draft in the workspace. Cancel keeps the draft in this tab. Signing out or reloading clears unsaved notes. General user exports exclude feedback. Each field accepts 600 characters. Draft notes are per developer, period, scope and included sprints. Shared Admin exports retain the included notes. The PDF uses browser fonts to draw feedback lines containing characters outside Latin-1. Those lines are images, so search and copy may be unavailable. Reviewers can read the saved text in the archive. Every new PDF carries a unique report ID. Scan a shared Admin PDF’s QR code to confirm registered issuance. Compare the displayed ID with the printed ID. Select the PDF to check the exact file against the scanned ID. Older codes still open the file verifier. The QR contains no identity, score, fingerprint or passkey.

Anyone can export unsigned reports. Admins who are already signed in can review and confirm the export without entering the passkey again. The shared Admin export dialog lists existing originals for the selected developer and dates. Changes to the archive during review require a fresh comparison. Shared Admin selects a developer and archives each signed PDF. Use **Report history** to retrieve originals, review versions and confirm one complete source for a period. **Verify PDF** checks the detached signature using the fingerprint and, after scanning, the report ID.

**Long evaluations** accept up to 1,096 inclusive days. Ranges over 92 days use a multi-quarter label. Save a full Admin report with open sprints before closing the tab. In **Report archive**, choose the developer and **Resume** on the saved version to restore open work, locked sprints and feedback. A provisional report only saves its included sprints. Review changed rules, employment dates and recorded leave before locking again. A saved draft does not count as an official result. Local-only signatures require the original browser profile.

## Analytics

The app shows instructions until a sprint has productive days. The summary and seven charts use the same selection in Workspace, Analytics and the PDF. Each chart has an empty state based on the data it needs. Dashed score segments identify open sprints. Signed bars replace the contribution ring when a metric has a negative total.

- Score Composition, Achieved vs Target, Strengths and Score Contribution use achieved points and multipliers.
- Parameter Trends shows Planned Hours, Efficiency and Issue Persistence percentages.
- Hours Utilization compares completed plus collaboration time with allotted hours.
- Ticket Throughput compares assigned, closed and reopened counts.

The chart wrapper destroys the previous Chart.js instance on cleanup. Keep calculations in `analytics.js` and chart configuration in `analyticsCharts.js` so the PDF can reuse them.

## Admin and Framework

Choose **Admin sign in** to open `#admin`. Private links show the same sign-in page until authentication succeeds. In shared mode the console opens on **Developers**. Use **Add developer** and **Save developer** to create a profile. Open **Report archive** to review historical reports, including those for inactive people. **Back to calculator** retains Admin access. When changing employees, **Keep period setup** copies only the dates, quarter, base and daily capacity into a fresh unlocked evaluation. **Sign out** clears the private session and restores the previous public draft.

- **Local mode** requires HTTPS or localhost and browser storage. On first use, enter and confirm a new local passphrase, then choose **Create and sign in**. The browser saves a salted verifier for that profile and origin. The lock controls the UI. It does not encrypt local records.
- **Shared mode** verifies the passkey with `GET /rh` and loads the private ledger. Unlocking never uploads local settings or usage. Choose **Sign out** to clear shared usage from memory and return to read-only mode.

The browser and Worker validate configuration and reject unrelated data, including private usage rows. Shared configuration saves and bulk ledger replacements include the version last read (`ETag`) in `If-Match`. If another admin has saved changes, preserve your work and review the latest data before reapplying edits. Export in-progress evaluations before reloading. See [Security](../SECURITY.md).

### Panels

- `SettingsPanel` manages weights, grades, reward bands and full configuration JSON. A blank maximum means infinity. **Below max** assigns the exact maximum to the next higher band. The default exceptions are 30% Planned Hours and 70% Efficiency. Exactly 100% Efficiency belongs to 91–100% at 1.10×. In shared mode, check the save indicator before locking or leaving.
- `HolidayManager` maintains company dates and the optional pool by year. Weekend dates have no additional impact on working days.
- `BulkIOPanel` and `DevUsagePanel` appear when unlocked. Bulk uploads replace the chosen dataset. Use [sample files](../samples/README.md) for these imports. Developer usage allows individual claims, moves and removals.
- `Framework` explains the workflow and [scoring rules](SCORING.md), computes examples using current settings and displays the history from `version.js`.

## Styling and accessibility

Use `src/App.css` for shared controls, grids, tables, breakpoints and theme variables. Light is the default. System listens to `prefers-color-scheme`. The browser saves the choice under `theme`, applies the resolved value to `data-theme` on the document root and passes it to Analytics.

Keep field labels associated with inputs, use unique IDs for repeated controls and expose pressed states for grade and theme buttons. Preserve keyboard focus styles, focusable tooltips, chart descriptions and table headers. Errors and warnings appear as alerts. Section boundaries contain rendering failures.

## Verify UI changes

Run `npm run build` and `npm run test:e2e`. The browser suite runs against local fixtures. For manual checks use `npm run dev` with the API unset. Review empty, populated and frozen states, keyboard navigation, both theme palettes and System mode. At narrow widths check that cards stack, dates remain usable and score tables remain legible.
