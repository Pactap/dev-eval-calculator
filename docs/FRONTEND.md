# Frontend guide

`App.jsx` owns the evaluation and the selected view. The top bar shows an India Standard Time clock, four tabs and the theme control. Switching tabs keeps current sprint inputs and lock snapshots. Reloading clears them, so export the report before leaving the page.

## Workspace

| Component | Behavior |
| --- | --- |
| `QuarterConfig` | Select a financial quarter, enter dates and adjust the 90-point base or 6-hour daily capacity. The suggested end is 84 days after the start. Clear a manual end date to resume suggestions on the next start change. Locking an untouched period generates drafts every 14 days. |
| `ReportDetails` and `ConfigGlance` | Enter the Employee ID before recording holiday usage. Name and joining date are optional. The active rules strip shows current weights and calendar counts. |
| `SprintCard` | Edit the sprint name, dates and metrics. The previous sprint owns an identical boundary date. The card explains days outside the evaluation and lists weekends, company holidays and the selected restricted day. |
| `MetricSection`, `Pill` and `Tip` | Render metric weights, help, input controls and multipliers. The two Tickets Marked Closed inputs edit the same value. |
| `ScoreTable` | For productive sprints, show each allocation, band or grade, multiplier and achieved amount. Inactive sprints earn zero. Zero closures use the configured final Issue Persistence band. |
| `AvailabilityPanel` and `QuarterlySummary` | Review in-period holidays, time off, achieved points and remaining allocation. A period spanning calendar years can show multiple restricted holidays. |

Sprint dates are controlled by the parent. A reversed range blocks sprint locking and export. If the selected grade disappears, Code Quality earns zero until a current grade is selected. The warning blocks the affected sprint's lock and the report export. Locked scores stay frozen until the reviewer unlocks the sprint.

Choose a declared restricted holiday on a productive day owned by the sprint. Clear it before moving that day outside the sprint. Removing the sprint releases a tracked entry. Shared changes require Admin access. During a write the affected controls are disabled, and a rejected write leaves the existing selection visible.

**Export PDF** requires a nonblank Employee ID, productive evaluation dates and at least one sprint with productive days. Resolve date or grade warnings and finish pending holiday changes first. The report uses the current evaluation, including unlocked results. The financial quarter is required to lock the period.

## Analytics

`AnalyticsView` shows instructions until a sprint has productive days. Each chart has an empty state based on the data it needs.

- Score Composition, Achieved vs Target, Strengths and Score Contribution use achieved points and multipliers.
- Parameter Trends shows Planned Hours, Efficiency and Issue Persistence percentages.
- Hours Utilization compares completed plus collaboration time with allotted hours.
- Ticket Throughput compares assigned, closed and reopened counts.

The chart wrapper destroys the previous Chart.js instance on cleanup. Keep calculations in `analytics.js` and chart configuration in `analyticsCharts.js` so the PDF can reuse them.

## Admin and Framework

`AdminUnlock` enables editing for the current page. Choose **Unlock to edit** in Admin.

- **Local mode** requires HTTPS or localhost and browser storage. On first use, enter and confirm a new local passphrase, then choose **Create and unlock**. The browser saves a salted verifier for that profile and origin. The lock controls the UI. It does not encrypt local records.
- **Shared mode** verifies the passkey with `GET /rh` and loads the private ledger. Unlocking never uploads local settings or usage. Choose **Lock editing** to clear shared usage from memory and return to read-only mode.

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
