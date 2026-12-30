# Performance Evaluation Centre

Version 4.10.0 calculates a developer's quarterly score in the browser from sprint hours, ticket counts and a team lead's code quality grade. Use **Workspace** for data entry and PDF export, **Analytics** to review trends, **Admin** for scoring rules and calendars, and **Framework** for worked examples using the active configuration.

**Export before reloading.** Sprint entries, locked scores, evaluation dates and developer details live in memory. The optional shared Worker stores configuration and restricted-holiday records, which can include employee identifiers. See [Configuration and privacy](#configuration-and-privacy).

## Evaluate a developer

1. In Workspace, select the financial quarter and enter the evaluation start date. The label identifies the report. The dates drive the math. The suggested end is 84 days after the start and stays editable.
2. Set the base score (default 90) and daily capacity (default 6 hours). Lock the period to create six fortnightly drafts for the suggested dates. You can set the first sprint number and nickname before locking. Existing dates, work or additional rows prevent automatic generation.
3. Enter the Employee ID before recording restricted holidays. Enter the full name and joining date if needed. Each sprint takes completed and collaboration hours, a grade, tickets assigned, tickets marked closed and tickets reopened.
4. Sprint numbers start at **001**. Enter one to three digits in the first row to renumber the open rows in sequence. Later rows can be edited individually. Nicknames are optional. New rows continue from the last number and skip numbers in use. Lock a sprint to freeze its calculated result for this session. Unlock it to recalculate under the current rules.
5. Check the quarterly summary and Analytics charts. Enter the Employee ID and wait for any holiday changes to finish before exporting.

## Export and verify reports

Open **Workspace → Reports**, choose the report type, then select **Export PDF**.

The preview, Analytics and PDF use the same selected sprints. Compare earned points with their combined base and review gains and shortfalls by metric. The seven charts cover score composition, progress against target, strengths, contributions, percentage trends, hours and tickets. A chart explains what is missing if it has no data.

Growth compares the two most recently completed sprints as percentages of their own bases. Consistency shows the range. The estimate applies the completed score-to-base ratio to the quarter base. Points still needed are measured from the completed score. Neither calculation awards any points.

**Manager feedback** adds optional observations and goals to the PDF. Notes are separate for each Employee ID and report type. They stay in the current tab and clear on reload. Shared Admin-signed exports include a QR code that opens the verifier. Select the original PDF there to check it.

- **Full evaluation** covers the whole evaluation, including open sprints. Resolve reversed dates and missing grades first. The period and at least one sprint must have productive days.
- **Provisional** works before quarter end. It includes every locked sprint with productive days that falls entirely within the evaluation period and ended before today in India. At least one must qualify. Unlock and re-lock any sprint with a partial or zero base after correcting the period. The report uses those frozen results for totals and charts.
- Filenames include the first and last included sprint numbers in report order and the generation date in India Standard Time. For example, `Dev-Eval-Report-Provisional-Sprints-001-003-2026-12-30.pdf`.

Anyone can export either report unsigned. Unlock **Admin** before exporting to sign it. Anyone can select **Workspace → Reports → Verify PDF** and choose the original file. The signature is stored separately, so use the calculator for verification. In shared mode only a SHA-256 fingerprint of the PDF goes to the Worker. Local signatures can only be checked in the original browser profile on the same site. See [Security](SECURITY.md) for limits.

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

- In Admin, unlock editing to manage company holidays and the restricted-holiday pool by year (2025–2050). Use [Bulk data](samples/README.md) for calendar or usage files. Upload replaces the selected dataset across all years.
- Weekends and company holidays reduce available working days. A weekend holiday has no additional effect.
- Select a declared weekday in the sprint to record a restricted holiday. The same day is available to different developers. Each developer can take one per calendar year. The workspace and full PDF summarize the evaluation period. Provisional reports cover only the included sprints.
- Clear the holiday before editing dates that would put it outside the sprint's counted days. Removing its sprint releases the recorded claim. Moving a claim checks the previous record and saves the result in one ledger write. A rejected write leaves the displayed claim in place. Check Developer Usage before retrying after a network failure.

## Configuration and privacy

**Admin → Evaluation Parameters → View rules** shows the active settings. Unlock to edit or export and import the full configuration as JSON. Both the browser and Worker reject invalid settings, unknown fields and unrelated datasets such as usage exports. Company holidays here are ISO date strings. Use the separate Bulk data panel for files containing named holiday rows. Old default bands migrate on load. Renamed or re-ranged bands and custom multipliers are preserved.

| Mode | What persists |
| --- | --- |
| Both | The browser saves theme and configuration in local storage. Sprint scores, report fields and locks reset on reload. |
| Local, no `VITE_CONFIG_API` | The browser stores holiday usage locally. Create a local Admin passphrase on first use in each browser profile. It guards the editing controls. Anyone with access to the profile can still inspect or change local data. |
| Shared, `VITE_CONFIG_API` set | The [Worker](worker/README.md) stores public configuration and private holiday usage in a Durable Object. Unlocking verifies the shared passkey and loads usage without uploading local records. Only unlocked admins can edit shared data. |

In shared mode, configuration edits save after a short delay. Wait for the sync indicator before leaving. If another admin changed the same dataset, preserve your work, load the latest version and reapply your changes. See [Security](SECURITY.md) for credential and data handling.

The ledger uses a normalized Employee ID (`PT-1042` and `pt1042` match) or the developer's name if the ID is blank. Without either, a selection stays in this evaluation only. Shared holiday claims can include the ID, date, sprint name and quarter label. Keep personal data out of public configuration and handle usage downloads and PDFs as private records.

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

`npm run deploy` runs `npm run check` and publishes `dist/` to the `gh-pages` branch. It does not publish the Worker. For shared installations, follow the [Worker rollout guide](worker/README.md) before publishing the app. Each document migrates from legacy KV on first access. Subsequent edits go to the Durable Object.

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
