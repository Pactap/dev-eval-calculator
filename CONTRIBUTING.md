# Contributing

Use Node.js 24.8+ or 22.22.3+ on the Node 22 line. Run `npm ci` and `npm run dev` for development. Leave `VITE_CONFIG_API` unset to use browser-local storage. The production environment points to a live Worker with employee data. Use synthetic data for all tests.

## Before opening a pull request

```sh
npm run check
node --test worker/*.test.mjs
npm run test:e2e
```

The first command runs app unit tests and builds static assets. The other two run Worker route and storage tests, then Chromium tests. None publishes a release. See the [Git workflow](docs/GIT_WORKFLOW.md) for review expectations.

The browser runner launches Vite on loopback with a synthetic fixture passkey. [tests/serve.mjs](tests/serve.mjs) disables environment files and runs the Worker against isolated in-memory storage. The first run may download Chromium. No live passkey, model, or manually started server is required.

Keep the shared `ADMIN_PASSKEY` secret and its digest out of the frontend. Use a separate local passphrase for browser-only development. See [Security](SECURITY.md) for data handling and [Worker setup](worker/README.md) for shared rollout.

For a focused run, use `npx e2e run tests/workspace.e2e.ts` or `npx e2e run tests/holidays.e2e.ts`. Inspect the failure trace under `.e2e/results/` and the server log at `.e2e/logs/app.log`. Keep these generated files local. Prefer accessible names and retrying assertions over sleeps.

## Changing scoring behavior

- Reproduce the issue with a test. Keep calculations in [scoring.js](src/scoring.js), date and band helpers in [utils.js](src/utils.js) and defaults in [constants.js](src/constants.js).
- For a new parameter, update `DEFAULT_CONFIG.weights` so weights total 1, add any new fields to `createSprint`, and cover the result in `computeSprintResult`. Check config validation, migration and JSON round trips.
- Verify the sprint controls, breakdown, quarterly summary, Admin settings, Analytics, PDF and Framework. Keep locked scores stable when the live configuration changes.
- For a band change, test exact edges, fractional values, zero, open-ended maxima, the **Below max** flag and previous saved configurations. Preserve admin customizations.
- For a holiday change, cover local and shared storage, stale or rejected writes, shared start dates and periods crossing a calendar year.
- Update [the scoring reference](docs/SCORING.md), README, in-app Framework and release notes alongside business rule changes. Check that worked examples use the same closed-ticket count for both ticket metrics.
