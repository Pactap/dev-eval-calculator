# Shared configuration, restricted holidays and report signatures

The optional Cloudflare Worker uses one SQLite-backed Durable Object for public scoring configuration, private restricted-holiday usage and report signatures. The same private object stores developer profiles, issued Admin PDFs, scores, decisions and feedback.

## Test locally

Run these commands from the repository root with synthetic data.

```sh
node --test worker/*.test.mjs
npm run test:e2e
```

Tests use in-memory bindings and a test-only passkey. A production preview can contact the live Worker.

## HTTP API

Use HTTPS and send `Content-Type: application/json` for POST and PUT. Each configuration or ledger document and each PUT body is limited to 1 MiB. Holiday POST bodies are limited to 16 KiB and verification POST bodies to 128 bytes. The archive request limit is 7 MiB.

| Method and path | Access | Behavior |
| --- | --- | --- |
| `GET /config` | Public | Returns validated configuration or `null` if unset. Keep private information out of every setting, including labels. |
| `PUT /config` | Admin | Replaces the configuration with a validated object. Requires `If-Match` and returns `{ "ok": true }`. |
| `GET /rh` | Admin | Verifies the shared Admin passkey and returns the full ledger. |
| `PUT /rh` | Admin | Replaces the full ledger. Requires `If-Match` and the developer-to-year map as the body. |
| `POST /rh/claim` | Admin | Claims a date with `{ devKey, year, entry }`. Supply `previous` to move an existing claim. |
| `POST /rh/release` | Admin | Releases the recorded date with `{ devKey, year, date }`. All three fields are required. |
| `GET /developers`, `POST /developers` | Admin | List and maintain versioned profiles and resolve ID changes. |
| `POST /archive` | Admin | List reports for a period, save, retrieve, approve, confirm and withdraw developer reports. |
| `POST /reports/verify` | Public | Accepts a lowercase SHA-256 fingerprint in `sha256`, a 32-character uppercase hex `reportId`, or both. Returns only `{verified: boolean}`. |

### Report signatures

**Client compatibility.** Deploy the Worker before publishing the matching calculator. The authenticated archive is the only supported shared issuance path. Older tabs using `/reports/register` cannot sign reports. Preserve any draft inputs before refreshing those tabs. Previously signed PDFs still verify. A newer client that cannot load the period must stop issuance instead of bypassing review.

Before issuance, send `POST /archive` with action `period`, developerId, developerRevision, quarterStart and quarterEnd. The response contains the archive revision and reports for those exact dates. Pass that revision as reviewedRevision on save. A concurrent change requires a fresh review. A changed report also requires expectedRevision and a reason. The Worker accepts existing 4.12 clients without reviewedRevision during rollout.

Public verification returns only a boolean `verified`. A registered ID confirms issuance. An exact-file comparison requires its SHA-256 fingerprint. No PDF or employee data belongs on that route. The old registration route is closed. New issuance uses authenticated `POST /archive` with the save action, employee key and revision, structured snapshot, filename and base64 PDF. Identical retries fetch the original. Changes require comparing the previous version and submitting the expected archive revision and a reason. The browser checks the returned file before download. General user exports bypass the archive.

The directory has a 1 MiB document limit. The Worker caps a PDF at 5 MiB, a snapshot at 256 KiB and the request at 7 MiB. Each person has a maximum of 500 reports, 8 MiB of snapshots including assembled results and a 512 KiB index budget on issuance. The decision index can grow to 1 MiB. The first limit reached stops issuance. Review usage before adoption, monitor capacity and plan a storage migration before reaching those limits. Files are private and have no automatic expiration.

The first shared issuance generates a separate ECDSA P-256 signing key pair in Durable Object storage. Preserve this object and its signature records across updates. Rotating `ADMIN_PASSKEY` leaves the signing keys intact. See [Security](../SECURITY.md#report-verification) for what verification establishes.

### Access

Send the shared Admin passkey in `X-Passkey` for protected requests. It grants access to all settings, usage records, developer profiles and reports. The browser verifies it through `GET /rh`. Local-only builds use a separate passphrase set up per browser profile.

`ALLOWED_ORIGINS` is a comma-separated list of exact browser origins. The default is `https://pactap.github.io`. Include the scheme and any nonstandard port, and omit paths and trailing slashes. The Worker handles `OPTIONS` preflight. Clients without an `Origin` header can call the API and must authenticate for protected routes.

The Worker calls `AUTH_LIMITER` before checking the passkey on each protected request. Public report verification has a separate rate limit key. The Worker returns `429` when throttled and `503` if the limiter is unavailable. The configured limit is approximately 30 requests per minute per IP at each Cloudflare location. Users sharing a public IP share that allowance. [Cloudflare rate limiting](https://developers.cloudflare.com/workers/runtime-apis/bindings/rate-limit/#locality)

### Replacing a document

Successful configuration and holiday operations return the document's `ETag`. Configuration and usage have independent revisions.

1. GET the document to edit, even when initializing an empty document. Save its `ETag`, including the quotes.
2. Edit that copy. Send the replacement to the same path using PUT and the original tag, for example `If-Match: "7"`.
3. Keep the new tag on success. On `412`, GET the latest document, reconcile the two versions and submit the merged copy with its current tag. Retrying the old body with a fresh tag could erase someone else's work.

All successful `/rh` operations return `{ ok: true, ledger }`. The map inside `ledger` looks like `{ "test1": { "2026": { "date": "2026-06-01" } } }`. Export a private backup before any bulk replacement. The UI converts its import file to this map.

**Developer Usage** backups use the version 1 `usage` array. Each row carries an `employeeId`, a `date`, the holiday `name` and, when recorded, the strings `sprintName` and `quarterLabel`. Import normalizes employee IDs and derives the year from the date. Records without an ID use their original `devKey` instead. This key can contain a person's name, so keep the backup private and preserve the exact key when merging records. Older files without sprint or quarter details still import.

### Moving or releasing a holiday

Each developer can claim one date per calendar year. To change a claim within one developer’s history, send the original key, year and date in `previous`. Include the permanent ID and current revision from the directory. A move cannot change the person.

```json
{
  "devKey": "test1",
  "year": "2026",
  "developerId": "<directory-uuid>",
  "developerRevision": 1,
  "entry": { "empId": "TEST1", "date": "2026-06-02" },
  "previous": { "devKey": "test1", "year": "2026", "date": "2026-06-01" }
}
```

The Worker checks the original date and the destination quota before saving the move in one write. For a release, send the original slot directly, for example `{ "devKey": "test1", "year": "2026", "date": "2026-06-02" }`. If the record has changed, refresh usage before trying again.

### Errors

| Status | Action |
| --- | --- |
| `400` | Check the JSON, configuration fields, ledger structure and dates. |
| `401` | Check the Admin passkey. |
| `403` | Check the request origin against `ALLOWED_ORIGINS`. |
| `409` | Refresh usage and resolve a changed or occupied holiday slot. |
| `412` | Reconcile edits with the latest document before retrying a stale PUT. |
| `413` | Reduce the request or resulting document size. |
| `415` | Send JSON with `Content-Type: application/json`. |
| `428` | GET the document and supply its `ETag` in `If-Match`. |
| `429` | Wait before retrying protected requests. |
| `503` | Check the secret, rate limiter, storage bindings and legacy document validity. |

## Setup and migration

**Personnel data rollout.** Review who holds the shared credential before enabling this version. It authorizes all directory, archive and decision operations. Confirm retention, access review, backup and alert ownership. Withdrawals keep the original. Prepare a coordinated frontend and Worker rollout because old clients cannot register new fingerprints. Public verification of historical signatures continues. Existing PDFs cannot be recovered from their hashes.

Back up the complete object, including the ledger, directory, signing keys, signatures, files, snapshots and decision records. Rehearse recovery in isolation with synthetic records. Pause writes before restoration, reconcile intervening changes, then verify profile IDs, entitlement balances, stored file digests, approvals and public checks before resuming. A rollback to the previous Worker would allow fingerprint-only signing, so pause issuance during rollback.

**Already using `SharedState`?** Keep the existing object and bindings. Deploy the Worker before publishing the frontend. Confirm the authenticated `period` response includes `qrRegistration: true` before publishing the frontend. The new client requires that capability before issuing a shared PDF and includes a verification ID when archiving. Back up the `qr:` index with the detached signatures. Older archived originals retain their original IDs and links. Check that an unknown ID and an unknown fingerprint return `verified: false`, then use a synthetic Admin report to check signing and public verification. A changed copy should fail verification. No additional KV migration is needed. The steps below apply to a new installation or an upgrade from KV.

Run Wrangler from `worker/` against the intended account and environment. For a new installation, create a dedicated KV namespace with `npx wrangler kv namespace create CONFIG`, set its ID in `wrangler.toml` and start at step 3. For an upgrade, keep the original `CONFIG` namespace.

1. **Pause all old writes before upgrading.** Block legacy clients and imports, allow in-flight writes to finish and wait for KV changes to propagate. Visibility can lag by 60 seconds or longer. [Cloudflare KV consistency](https://developers.cloudflare.com/kv/concepts/how-kv-works/#consistency)
2. **Back up and review both KV documents offline.** Keep `scoring` and `rhLedger` exports private and outside the repository. Check the public settings for sensitive text, unknown fields and invalid values. Check usage by developer and year, and verify both documents fit the size limit. Preserve the originals before correcting legacy data.
3. **Rotate credentials outside the repository.** Generate a new, unique `ADMIN_PASSKEY` with 32–256 printable ASCII characters and no spaces. Use a different value from the old `PASSKEY`. Keep secrets out of source, Vite variables and command arguments. Enter the secret through `npx wrangler secret put ADMIN_PASSKEY`. Keep writes paused because this command deploys a Worker version immediately. [Cloudflare secrets](https://developers.cloudflare.com/workers/configuration/secrets/#via-wrangler)
4. **Deploy the Worker before the frontend.** Verify `ALLOWED_ORIGINS`, `AUTH_LIMITER`, `CONFIG` and `SHARED_STATE` in `wrangler.toml`. Run `npx wrangler deploy`. The Wrangler migration provisions the `SharedState` class. The first access to each document imports it separately from KV, including an absent key as `null` for configuration or `{}` for usage.
5. **Verify both reads before resuming writes.** Compare `GET /config` and authenticated `GET /rh` with the reviewed backups. Invalid legacy configuration returns a generic `503` before import. Correct the unimported KV document manually, wait for propagation and retry. After successful import, the Durable Object owns that document. KV edits no longer affect it. Reverting to a KV-only Worker would expose stale data.
6. Retire the old `PASSKEY` secret and distribute the new credential privately. Set `VITE_CONFIG_API` to the approved HTTPS Worker URL before building and publishing the frontend. Verify Admin unlock and both documents, then resume writes. The frontend deploy script publishes GitHub Pages only. Omit the variable for local-only operation.

An empty server never triggers an automatic upload from the browser cache. To migrate local-only usage, open the original origin and profile and export **Admin → Bulk data → Developer Usage**. Reconcile it offline with a current shared backup by Employee ID and year. Import the complete merged dataset in shared mode.

See the [security policy](../SECURITY.md) for privacy boundaries and access limitations.

## Report registry continuity

Roll out the compatible storage handler before publishing a client that needs a new operation. During a mixed rollout, clients should retry an unavailable registry later. Never fall back to an unsigned download labelled as signed. Keep the report-capable Worker from 791804e as the rollback baseline for this release. Avoid older versions that do not understand reports or write only to KV.

Only an authorized Cloudflare operator should restore or rotate signing state. The Admin passkey is separate from the signing key. Rotate the passkey through the Worker secret without replacing the report keys. Preserve the entire object, including the v1 key pair, signature records, scoring rules, usage and revisions. A partial restore can break historical verification. The registry has no automatic expiry. Agree on a retention period and retain the corresponding verification keys before retiring any record.

Before a recovery, pause writes, record the current recovery point and obtain approval for any changes that would be lost. Reconcile both documents and check an original synthetic signed PDF and a changed copy before resuming. Cloudflare's [SQLite point-in-time recovery](https://developers.cloudflare.com/durable-objects/api/sqlite-storage-api/) replaces the entire object in place. A local snapshot rehearsal cannot validate production point-in-time recovery.
