# Performance Evaluation Centre

React 18 and Vite build a single-page sprint evaluation tool. The browser computes scores and generates PDF reports. An optional Cloudflare Worker shares scoring rules, holiday calendars and restricted-holiday usage. The current version and in-app history live in `src/version.js`.

## Local workflow

Use Node 24.8+ or 22.22.3+ on the Node 22 line for the browser runner. Install from the lockfile with `npm ci`.

| Command | Scope |
| --- | --- |
| `npm run dev` | Vite development server, normally local-only |
| `npm test` | Node tests in `tests/*.test.mjs` |
| `node --test worker/*.test.mjs` | Worker request handling, KV migration and Durable Object storage |
| `npm run test:e2e` | Deterministic browser tests against a separate local Vite server |
| `npm run build` | Write the production bundle to `dist/` |
| `npm run check` | Run the app unit tests and build |

The local production environment can point to a live Worker. Keep real employee data and passkeys out of tests. Use the test harness for shared-mode checks. Previewing the production bundle can reach live data. The deploy script publishes to GitHub Pages.

## Where to change things

| Area | Files |
| --- | --- |
| App shell, evaluation state, sprint actions, theme and report details | `src/App.jsx`, `src/App.css` |
| React providers, errors and notifications | `src/main.jsx`, `src/configStore.jsx`, `src/ErrorBoundary.jsx`, `src/notify.jsx` |
| Admin unlock and local passphrase setup | `src/components/AdminUnlock.jsx`, `src/localPasskey.js`, `src/configStore.jsx` |
| Default configuration, migration and validation | `src/constants.js`, `src/configValidation.js` |
| Date math, bands, score totals and time off | `src/utils.js`, `src/scoring.js`, `src/availability.js` |
| Usage, JSON datasets and shared persistence | `src/restrictedHolidays.js`, `src/bulkIO.js`, `worker/worker.js`, `worker/storage.js` |
| Charts and reports | `src/analytics.js`, `src/analyticsCharts.js`, `src/pdfReport.js` |
| View components and interaction patterns | `src/components/`, [Frontend](docs/FRONTEND.md) |
| Test infrastructure | `e2e.config.ts`, `tests/serve.mjs`, `tests/`, `worker/*.test.mjs` |

## Shared storage

Keep the local browser passphrase separate from the Worker's `ADMIN_PASSKEY` secret. Shared unlock verifies access through `GET /rh` and never uploads local data. Keep the shared passkey and its digest out of client code and Vite variables. Validate public configuration in both layers to prevent accidental publication of usage records.

The Durable Object imports each legacy KV document once and serializes changes. Full replacements must send the document's current ETag in `If-Match`. Preserve the exact origin allowlist, request size limits and rate limits. See [Security](SECURITY.md) and [Worker rollout](worker/README.md).

## Scoring invariants

- Defaults are 90 points and 6 hours per productive day. The suggested end is 84 days after the start. Adjacent sprints share a boundary date that counts only in the earlier sprint.
- Daily rate divides the base by productive days in the evaluation. A sprint earns its base from days inside the evaluation and uses its full productive span for allotted hours. Locking freezes the sprint result until unlock. Reloading discards the evaluation.
- `DEFAULT_CONFIG.weights` assigns 40% to Planned Hours, 20% to Code Quality, 40% to Efficiency and 0% to Issue Persistence. Exclude rework from completed and collaboration time. Count each QA reopen even if the ticket closed in an earlier sprint. Efficiency and Issue Persistence share the same closed count.
- Use `getBand` for every threshold. Shared edges go to the lower band except when it has `exclusiveMax`. The default exceptions are 30% Planned Hours and 70% Efficiency. At 100% Efficiency the multiplier is 1.10×.
- A missing grade earns no quality points and blocks locking the affected sprint and exporting. Zero assigned earns no efficiency credit. Zero closed uses the last configured Issue Persistence band. An inactive sprint earns zero.

## Change checklist

Update [Scoring](docs/SCORING.md), the Framework tab and boundary tests when changing a rule. For a new metric, check the default weights, validation, editor, sprint controls, score table, summary, analytics and PDF together. Test saved configuration upgrades with default and customized bands. Keep release notes, `src/version.js`, package metadata and the lockfile aligned.

See [Architecture](docs/ARCHITECTURE.md) for storage and API boundaries.
