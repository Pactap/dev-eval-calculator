# Architecture

Vite builds one React application with a relative production asset base for GitHub Pages. Scoring, analytics and PDF creation run in the browser. Setting `VITE_CONFIG_API` at build time enables shared configuration, holiday usage, developer profiles and report history through a Cloudflare Worker and one SQLite-backed Durable Object.

## State ownership and lifetime

`src/main.jsx` nests the application under React Strict Mode, an error boundary, `NotificationProvider` and `ConfigProvider`. The active tab is React state. Switching views keeps the evaluation mounted in `App.jsx`.

| Owner | Data | Lifetime |
| --- | --- | --- |
| Worker | Developer records, issued reports, stored originals and official decisions | Private Durable Object storage with authorized browser reads |
| `App.jsx` | Draft report details, period, base, capacity, sprint inputs, lock snapshots and selected view | Current page only. Reloading clears these values. |
| `useTheme` in `App.jsx` | Light, Dark or System preference | Browser storage under `theme` |
| `configStore.jsx` | Weights, bands, grades, company dates, names and restricted pool | Browser cache under `devEvalConfig.v1`, optionally shared through `/config` |
| `restrictedHolidays.js` | Local usage by developer key and calendar year | Browser storage under `rhLedger.v1` in local mode |
| `configStore.jsx` and Worker | Shared holiday usage | Durable Object record `rhLedger`, with a browser copy in memory while Admin is unlocked |
| `AdminConsole.jsx`, `AdminUnlock.jsx` and `configStore.jsx` | Private navigation, editing access and shared passkey | In memory until sign-out or page exit. The URL holds only a section name. |
| `reportSignatures.js` and Worker | Detached Admin signatures | Shared signatures and signing keys live in the Durable Object. Local signatures and public keys live in the original browser profile. |

A restricted-holiday entry can include an employee ID, date, sprint name and financial quarter label. The developer key uses the normalized Employee ID or a normalized name if no usable ID exists. An unidentified selection remains in its sprint only. Use the Employee ID before recording usage so the ledger can identify the developer consistently.

## Evaluation pipeline

1. `QuarterConfig` sends changes to `App.jsx`. Defaults are 90 points and 6 hours per productive day. The end date follows the start by 84 days until manually edited. Locking an otherwise untouched period generates drafts every 14 days, preserving the first sprint number and nickname. Sprint IDs remain stable during renumbering.
2. `utils.js` counts weekdays excluding company holidays. The daily rate is the evaluation base divided by that count, or zero if there are no productive days.
3. `App.jsx` derives `sprintsWithWD`. If a sprint begins on the preceding sprint's end date, the earlier sprint owns that day. Each sprint excludes its own restricted holiday. Its full productive span determines allotted hours. Only days inside the evaluation earn base points.
4. `scoring.js` computes each open sprint from those counts, the daily rate, capacity and active configuration. Locking captures counts and `lockedResult`. The app reuses that result until unlock even when settings or dates change. `computeQuarterlySummary` aggregates both open and frozen results.
5. The workspace and `AnalyticsView` consume the same results. `analytics.js` prepares series and `analyticsCharts.js` builds Chart.js configurations. The app loads `pdfReport.js` on demand for export. Both the availability panel and report use `summarizeAvailability` from `availability.js` to limit holiday totals to the evaluation period.

See [Scoring](SCORING.md) for the formulas and [Frontend](FRONTEND.md) for the controls.

## Report pipeline

The selected sprint rows, their results and their summary feed both the browser preview and the PDF. The seven chart definitions come from `reportCharts`. The shared `reportInsights` function compares frozen scores in completion-date order for growth, preserving report order for the table and filename. It estimates quarter points from combined completed points divided by completed base, multiplied by the quarter base. A missing activity history or a change in the daily rate suppresses the estimate. Neither forecasts nor feedback feed scoring. Manager notes live only in React state, keyed by employee and report type.

`completedSprints` selects locked rows with a positive base, no frozen cross-period adjustment, both dates inside the evaluation and an end date before the current date in India. Provisional reports use only those snapshots for totals, detail and charts. The quarter's daily rate remains the scoring basis. The percentage of base uses the included sprints' combined base. The filename and report timestamp use the same instant in India Standard Time.

`pdfReport.js` renders one blob. Unsigned and local-only reports stay in the browser. Shared Admin exports submit the PDF and a structured snapshot to `POST /archive`. The Worker checks the person and scoring inputs using `lifecycle.js`, stores the original with its signature, and returns the authoritative file. The client checks the returned digest before download. `POST /reports/verify` accepts the report ID for a scan, the file fingerprint for an upload, or both for a comparison. Only a comparison binds the file to a particular scanned ID. Private developer records are managed separately via `/developers`.

## Configuration and migration

`DEFAULT_CONFIG` and `createSprint` live in `constants.js`. The store calls `reviveConfig` in `configValidation.js` for saved data, network reads and Settings imports. It validates structure and dates, fills missing defaults, converts numeric strings and restores JSON `null` upper bounds to infinity. Bulk calendar and usage files go through separate parsers in `bulkIO.js`.

For versions before `bandsVersion: 2`, `upgradeBands` matches the old label and both bounds together. It preserves custom multipliers, renamed or re-ranged rows and explicit edge choices. The normalized configuration carries version 2. `getBand` rounds percentages to six decimals before comparing edges. The lower band owns a shared edge unless its `exclusiveMax` flag transfers that edge to the next band. The bottom band includes its minimum.

With the API configured, the store fetches public `GET /config` at startup. The Worker returns validated settings or `null` when unset. Unlocking Admin never automatically uploads cached configuration or local usage. Admin edits trigger a debounced `PUT /config` while unlocked.

## Shared storage and access

Local Admin uses a passphrase set up per browser profile. Shared Admin verifies the entered passkey with `GET /rh`. The Worker checks `X-Passkey` against its `ADMIN_PASSKEY` secret for every ledger operation and configuration write. It checks browser origins against `ALLOWED_ORIGINS` and applies `AUTH_LIMITER` before authentication. An unavailable limiter blocks protected requests with `503`.

`worker/storage.js` routes requests to the same named `SharedState` instance through `SHARED_STATE`. The object serializes each read, precondition check and write with `blockConcurrencyWhile`. On first access it imports each document separately from the legacy `CONFIG` namespace. Failed validation leaves that document uninitialized. After import, all reads and writes use Durable Object storage. See the [Worker rollout guide](../worker/README.md#setup-and-migration) for the write pause, private backups and verification.

Each document stores its value and revision together. Successful responses carry an `ETag` for that document. Both `PUT /config` and bulk `PUT /rh` require the matching revision in `If-Match`. Missing tags return `428`. A stale tag returns `412` so the client can fetch the current document and reconcile changes.

## Restricted-holiday writes

- The workspace checks the declared pool, counted sprint dates, weekends, company holidays and one-per-calendar-year quota. Moving a shared boundary or removing a sprint cannot leave an adjacent claim outside its counted dates.
- In local mode the workspace can record usage directly. In shared mode an explicit bulk import replaces the entire ledger through `PUT /rh`.
- A move sends `previous` with the recorded developer key, year and date alongside the new entry in `POST /rh/claim`. The Worker checks the previous date and destination quota before writing once. Clearing or removing a tracked sprint uses `POST /rh/release` with the original identity and date. The UI waits for success and surfaces rejected changes.
- Concurrent claims see the latest committed ledger. A stale date or conflicting destination returns `409` and leaves both slots unchanged.

## Test boundaries

`npm test` runs pure module tests. `node --test worker/*.test.mjs` exercises Worker routes and migration with in-memory KV and Durable Object bindings. `npm run test:e2e` starts the isolated Vite server in `tests/serve.mjs` and runs browser tests. Shared cases call the actual Worker handler with a separate in-memory store per namespace and a test-only passkey. The server ignores environment files. The production bundle can contact live services when opened.
