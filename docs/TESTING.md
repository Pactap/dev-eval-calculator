# Evaluation regression checks

Run from the repository root with Node 24.8+ or 22.22.3+ on the Node 22 line and dependencies installed via `npm ci`.

| Command | Coverage |
| --- | --- |
| `npm test` | Scoring, dates, configuration, holidays, analytics, provisional eligibility, filenames and signatures |
| `node --test worker/*.test.mjs` | Worker routes, one-time KV migration, serialized updates and storage failures |
| `npm run test:e2e` | Chromium, local storage and the Worker with isolated in-memory storage per test |
| `npm audit` and `npm audit --omit=dev` | Known dependency advisories for the full tree and production dependencies |
| `npm run build` | Compile production assets without opening them |

The first browser run may download Chromium. The runner starts Vite on a free loopback port with environment files disabled and points shared cases at the local Worker. A synthetic fixture passkey exercises the same unlock path as the app. Vite leaves the authentication code unchanged. No model or real credentials are needed. Inspect failed steps in `.e2e/results/*/trace.md`. Do not use production preview for these tests.

## Report checks

1. Set Sprint 001 to 7 and add a nickname before locking the period. Check 007–012 for the default six drafts. Verify that duplicate numbers and sequences beyond 999 leave inputs intact. Check that Tickets Assigned comes first under Efficiency.
2. Mix locked and open rows, a date range crossing the quarter boundary and a sprint ending today in India. Check that only fully elapsed, in-period locked rows with productive days appear in the provisional PDF. Check that partial and zero-base locks stay excluded after editing the dates until recalculated. Verify the totals, charts, first and last included sprint numbers and IST generation date.
3. Choose General user and Admin with editing locked and unlocked. Check that signed-out Admin exports request a passkey, active Admin sessions require confirmation without a second login, and shared exports check the selected developer and save before downloading. Check the original signed file with **Reports → Verify PDF** after locking Admin. An unsigned file and a changed copy must fail verification. Simulate an archive failure and confirm no signed file downloads.
4. Verify that public verification requests contain only the report ID, SHA-256 fingerprint or both and that directory and archive requests require Admin access. Check duplicate retries against the original bytes, changed versions, stale decisions and withdrawals. Check that public verification returns no keys or signatures. Local signatures should verify only in the originating browser profile.

5. Check all seven chart titles and the corresponding empty states. Switch between Analytics and Reports and verify the selection persists. Check that draft feedback stays out of provisional exports, and change the Employee ID to confirm that feedback is isolated. Verify the signed shared PDF QR code points only to the original site’s verifier and confirms issuance without opening the file picker. Compare a different signed PDF against the scanned ID and expect a mismatch.

## Shared-mode checks

Use synthetic records. Open `#admin/reports` while signed out. Check that only sign-in appears. Sign in, visit the calendar and import sections, sign out and revisit a private link. Verify that an incorrect shared passkey leaves Admin locked and that unlocking with the fixture passkey reads usage without uploading local settings or records. Test local passphrase setup separately. Reject usage exports and unexpected nested fields at both public configuration entry points.

For concurrent edits, fetch the same document twice, save one change and verify that replacing it with the earlier ETag fails. Check that missing `If-Match` headers, disallowed browser origins, oversized requests and rate-limited requests cannot change stored data. See [Security](../SECURITY.md) and the [Worker rollout guide](../worker/README.md).

## Reporting release checks

Run `npm run check:release` before publishing Pages. It requires a configured `origin` and network access for the published version comparison. The check reads the existing Pages revision and requires a newer version, current release notes and a matching build manifest. It never publishes files. For an independent concurrency comparison run `npm run test:e2e -- --workers 3 --retries 0` and then `npm run test:e2e -- --workers 1 --retries 0`. Preserve the first result before starting the second.

Confirm the footer, current Framework entry and both PDF modes show the release number. Check that invalid base or capacity and double-counted productive dates block affected exports. A shared endpoint belongs to the earlier sprint. Check locked and skipped numbers, chart gaps on zero closures, and a usage export/import round trip with sprint and quarter labels.

## Issues reproduced during 4.10.0 testing

| Scenario | Before the fix | Regression check |
| --- | --- | --- |
| Remove Sprint 001, then add a sprint | Two rows named Sprint 002 | New number is 003 |
| Reverse sprint dates | Zero days without an explanation | Warning and disabled lock |
| Locate date and numeric controls by label | Visible text was detached from inputs | Enter a one-day period and fractional hours by label |
| Remove a selected grade | Good earned 1.30× without a selection | Zero grade points and blocked lock and full export until selection |
| Load numeric strings and a custom final Issue Persistence band | 30% fell below its threshold and zero closures showed the default label | Normalize on load and display the configured band |
| Read saved custom bands | A matching label or range alone triggered migration | Require the original label and bounds together |
| Import calendar objects into Settings or use a string checkbox value | Invalid configuration accepted | Reject invalid dates, objects and non-boolean flags before adoption |
| Remove a sprint with a holiday | Annual quota remained used | Release under the recorded identity, retain the sprint on failure |
| Edit dates around a holiday | An excluded date could remain charged | Require clearing it before moving the boundary |
| Simulate HTTP 503 on release or move | The UI reported success or lost the previous claim | Retain the record and show an error |
| Simulate a failed ledger read | A write could replace all existing records | Respond with 503 and skip the write |
| Review a period spanning New Year | Only the first restricted holiday appeared | Show both years in Availability |
| Download a report with a later year's calendar configured | The first page listed unrelated dates | Inspect the compressed PDF page for in-period and out-of-period dates |

The suite also checks 30% and 40% Planned Hours, 70% and 100% Efficiency, 10% Issue Persistence, the resulting score, Analytics and Framework. The in-memory tests do not exercise Cloudflare's production runtime, bindings or deployment settings.
