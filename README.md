# Performance Evaluation Centre

Version 4.15.0 calculates a developer’s evaluation score in the browser from sprint hours, ticket counts and a team lead's code quality grade. Use **Workspace** for data entry and PDF export, **Analytics** to review trends, **Admin sign in** for the management console, and **Framework** for worked examples using the active configuration.

**Export before reloading.** Unexported work lives in memory. The optional shared Worker stores rules, holiday records, the private developer directory and shared Admin reports. See [Configuration and privacy](#configuration-and-privacy).

## Evaluate a developer

1. In Workspace, select the financial quarter and enter the evaluation start date. The label identifies the report. The dates drive the math. The suggested end is 84 days after the start and stays editable.
2. Set the base score (default 90) and daily capacity (default 6 hours). Lock the period to create six fortnightly drafts for the suggested dates. You can set the first sprint number and nickname before locking. Existing dates, work or additional rows prevent automatic generation. Unlock the evaluation period before adding or removing sprints.
3. Shared Admin selects a directory entry. For manual reports enter the employee ID and optionally the full name and joining date. Each sprint takes completed and collaboration hours, a grade, tickets assigned, tickets marked closed and tickets reopened.
4. Sprint numbers start at **001**. Enter one to three digits in the first row to renumber the open rows in sequence, skipping numbers reserved by locked sprints. Later rows can be edited individually. Nicknames are optional. New rows continue from the last number and skip numbers in use. Lock a sprint to freeze its calculated result for this session. Unlock it to recalculate under the current rules.
5. Check the quarterly summary and Analytics charts. Enter the Employee ID and wait for any holiday changes to finish before exporting.

## Export and verify reports

Open **Workspace → Reports**, choose the report type, then select **Export PDF**. Choose **General user** or **Admin** each time, even if settings are already unlocked.

The preview, Analytics and PDF use the same selected sprints. Compare earned points with their combined base and review gains and shortfalls by metric. The seven charts cover score composition, progress against target, strengths, contributions, percentage trends, hours and tickets. A chart explains what is missing if it has no data.

Growth compares the two most recently completed sprints as percentages of their own bases. Consistency shows the range. The estimate applies the completed score-to-base ratio to the quarter base. Points still needed are measured from the completed score. Neither calculation awards any points.

**Manager feedback** can be edited in the workspace or during the final Admin export review. Both editors share the same draft. General user exports always exclude feedback. Draft notes stay in this tab and are scoped to the person, period, coverage and report type. Shared Admin exports archive the included feedback. Every new PDF carries a unique report ID. Scan a shared Admin PDF’s QR code to confirm registered issuance. Compare the displayed ID with the printed ID. Select the PDF to check the exact file against the scanned ID. Older codes still open the file verifier.

- **Full evaluation** covers the whole evaluation, including open sprints. Resolve reversed dates and missing grades first. The period and at least one sprint must have productive days.
- **Provisional** works before quarter end. It includes every locked sprint with productive days that falls entirely within the evaluation period and ended before today in India. At least one must qualify. Unlock and re-lock any sprint with a partial or zero base after correcting the period. The report uses those frozen results for totals and charts.
- Filenames include the first and last included sprint numbers in report order and the generation date in India Standard Time. For example, `Dev-Eval-Report-Provisional-Sprints-001-003-2026-12-30.pdf`.

### Private developer history

1. Choose **Admin sign in** and enter your shared passkey. The console opens on **Developers**. Choose **Add developer**, fill in the six profile fields and choose **Save developer**. Use the single-name option where appropriate. Employee IDs retain leading zeros. Case, spaces and hyphens do not distinguish IDs. Review duplicates and older usage records. A corrected ID remains reserved to that person. Deactivate listings to hide them, or record an employment end date. A rehire keeps the same history.
2. Choose **Back to calculator** and select the person by name or employee ID. To switch people without re-entering dates, quarter, base or daily capacity, choose **Keep period setup**. This clears personal inputs and unlocks the period. Set the quarter and dates, then lock the period to create the entire plan. Leave later slots in place. Employment and restricted leave change eligible days while the daily rate still uses company working days. Lock each reviewed row, explicitly confirming any zero work.
3. In **Reports**, export **Provisional** for one completed sprint or all eligible sprints to date. Only locked sprints entirely inside the period that ended before today in India qualify. A **Full evaluation** can include open drafts. Before saving as Admin, review reports for that developer and date range. You can download an earlier original from the list. A successful shared Admin export saves the original before download. An identical retry retrieves it. Changed versions need review.
4. Open **Admin console → Report archive** and choose **Report history** beside the developer. Resume an original or continue approved sprint rows, complete the remaining work and export a full report. Resuming replaces the working draft after confirmation. It does not change the leave ledger. Provisional feedback stays with its source. Use **New evaluation** to start the next period for the same person.
5. Approve individual sprint evidence and explicitly confirm the complete set, or confirm a completed full evaluation directly. Cumulative reports remain progress snapshots. Only one confirmed result contributes per period. Review replacements, give a reason and withdraw invalid evidence. Withdrawing an individual sprint also withdraws reports that use the same work. Correct the sprint data before reissuing. Editing feedback alone cannot reinstate withdrawn sprint evidence. A signature remains verifiable after withdrawal. It does not certify current official status.

Check that shared settings have synced before you choose **Sign out**. Unsynced settings are discarded at sign-out. The public workspace is restored. Unexported Admin edits are temporary and downloads remain on disk. The directory and archive require a shared Worker connection. Standalone local signing remains limited to that browser.

At **Export PDF**, choose **General user** for an unsigned download without archive storage. Choose **Admin**, sign in if needed, review the developer and archive notice, then select **Save and download**. An active Admin session needs no second passkey prompt. This also unlocks Admin for the current tab. Sign out when finished. Anyone can select **Workspace → Reports → Verify PDF** and choose the original file. The signature is stored separately, so use the calculator for verification. Shared verification sends only the report ID, the SHA-256 fingerprint or both. Shared Admin export saves the original file, feedback and evaluation data in private Cloudflare storage. Local signatures can only be checked in the original browser profile on the same site. See [Security](SECURITY.md) for limits.

## Scoring at a glance

The daily rate equals the quarter base divided by productive days in the evaluation period. Each sprint gets that rate times its productive days inside the period. Capacity and percentages use the whole sprint. Adjacent sprints that meet on the same date count it in the earlier sprint.

For example, 90 points over 60 productive days gives 1.5 points per day. A ten-day sprint inside the period gets 15 base points and 60 allotted hours at the default capacity. For each parameter, multiply those 15 points by its weight and multiplier.

| Parameter | Sprint input | Default weight | Multiplier | Points |
| --- | --- | ---: | ---: | ---: |
| Planned Hours | 40 completed + 8 collaboration out of 60 hours, 80% | 40% | 1.20× | 7.20 |
| Code Quality | Good | 20% | 1.30× | 3.90 |
| Efficiency | 40 closed out of 50 assigned, 80% | 40% | 0.40× | 2.40 |
| Issue Persistence | 2 reopened out of 40 closed, 5% | 0% | 1.50× | 0.00 |
| **Sprint total** | | **100%** | | **13.50** |

**Band boundaries in 4.10.0** belong to the lower band. At exactly 100%, Efficiency earns 1.10× in `91-100%`. Values above 100% earn 1.30×. The lowest band includes zero. The two “Below” bands stop short of their upper limits, so exactly 30% Planned Hours enters `30-40` and exactly 70% Efficiency enters `70-80%`. Admins can set this behavior with **Below max**.

No activity earns zero. Zero assignments earn zero Efficiency credit. Zero closures select the last configured Issue Persistence band. If an open sprint's grade disappears, Code Quality earns zero until the reviewer selects a valid grade. The app blocks that sprint's lock and full PDF export while its grade is missing.

See the [scoring reference](docs/SCORING.md) for all default bands, grade multipliers, rounding, calendar rules and edge cases.

## Holidays and availability

- Sign in and open **Holiday calendar** to manage company holidays and the restricted-holiday pool by year (2025–2050). Use [Import & export](samples/README.md) for calendar or usage files. Upload replaces the selected dataset across all years.
- Weekends and company holidays reduce available working days. A weekend holiday has no additional effect.
- While signed in, select a declared weekday in the sprint to record a restricted holiday. The same day is available to different developers. Each developer can take one per calendar year. The workspace and full PDF summarize the evaluation period. Provisional reports cover only the included sprints.
- Clear the holiday before editing dates that would put it outside the sprint's counted days. Removing its sprint releases the recorded claim. Moving a claim checks the previous record and saves the result in one ledger write. A rejected write leaves the displayed claim in place. Check **Holiday usage** before retrying after a network failure.

## Configuration and privacy

Sign in and open **Scoring rules** to edit settings or transfer the full configuration as JSON. Both the browser and Worker reject invalid settings, unknown fields and unrelated datasets such as usage exports. Company holidays here are ISO date strings. Use **Import & export** for files containing named holiday rows. Old default bands migrate on load. Renamed or re-ranged bands and custom multipliers are preserved.

| Mode | What persists |
| --- | --- |
| Both | The browser saves theme and configuration in local storage. Sprint scores, report fields and locks reset on reload. |
| Local, no `VITE_CONFIG_API` | The browser stores holiday usage locally. Create a local Admin passphrase on first use in each browser profile. It guards the editing controls. Anyone with access to the profile can still inspect or change local data. |
| Shared, `VITE_CONFIG_API` set | The [Worker](worker/README.md) stores public settings, private holiday usage, developer profiles and signed Admin reports in a Durable Object. Unlocking verifies the passkey and loads usage and profiles. Only unlocked admins can edit shared data. |

In shared mode, configuration edits save after a short delay. Wait for the sync indicator before leaving. If another admin changed the same dataset, preserve your work, load the latest version and reapply your changes. See [Security](SECURITY.md) for credential and data handling.

Local usage prefers a normalized Employee ID (`PT-1042` and `pt1042` match) or the developer's name if the ID is blank. Without either, a selection stays in this evaluation only. Shared claims require a directory selection and can include the ID, date, sprint name and quarter label. Keep personal data out of public configuration and handle usage downloads and PDFs as private records.

## Development

Use Node.js 24.8+ or 22.22.3+ on the Node 22 line for the e2e runner. The app uses React 18, Vite 6, Chart.js 4, jsPDF and jspdf-autotable.

```sh
npm ci
npm run dev
```

Run checks separately from the development server.

```sh
npm test                           # Node tests for the app
node --test worker/*.test.mjs      # Worker routes and storage
npm run test:e2e                   # deterministic Chromium tests
npm run check                      # app Node tests plus production build
```

The browser suite starts its own loopback Vite server, disables environment files and runs shared-mode tests against the local Worker with isolated in-memory storage. The first run may download Chromium. No model or production passkey is needed. See [Contributing](CONTRIBUTING.md) for focused runs and traces.

## Build and deployment

`npm run build` writes static files to `dist/` with a relative base. Production builds load `.env.production` when present. This Git-ignored file points to a live Worker in the current checkout. Opening a production preview can contact that service. Use the isolated browser suite for testing.

`npm run check:release` runs the app tests, build, Worker tests and browser tests, then compares the release version with the published Pages branch. The release check reads the current `gh-pages` revision from `origin`. `npm run deploy` runs this gate and publishes `dist/` to the `gh-pages` branch. It does not publish the Worker. For shared installations, follow the [Worker rollout guide](worker/README.md) before publishing the app. Each document migrates from legacy KV on first access. Subsequent edits go to the Durable Object.

## Repository guide

| Path | Responsibility |
| --- | --- |
| [src/App.jsx](src/App.jsx), [components](src/components/) | Evaluation state, theme, view tabs, sprint controls and reporting |
| [constants.js](src/constants.js), [scoring.js](src/scoring.js), [utils.js](src/utils.js) | Defaults, migration, scoring, dates and band lookup |
| [configStore.jsx](src/configStore.jsx), [configValidation.js](src/configValidation.js) | Configuration context, validation, persistence and synchronization |
| [restrictedHolidays.js](src/restrictedHolidays.js), [availability.js](src/availability.js), [bulkIO.js](src/bulkIO.js) | Holiday ledger, summaries and JSON formats |
| [analytics.js](src/analytics.js), [analyticsCharts.js](src/analyticsCharts.js), [pdfReport.js](src/pdfReport.js) | Chart data, chart definitions and PDF generation |
| [worker/worker.js](worker/worker.js), [worker/storage.js](worker/storage.js) | Optional shared API, migration and storage |
| [tests](tests/), [e2e.config.ts](e2e.config.ts) | App unit tests, browser tests and isolated test server |

Read the [architecture](docs/ARCHITECTURE.md), [frontend guide](docs/FRONTEND.md), [security guidance](SECURITY.md), [Git workflow](docs/GIT_WORKFLOW.md) and [changelog](CHANGELOG.md). The in-app version history lives in [src/version.js](src/version.js).

## License

[MIT](LICENSE).
