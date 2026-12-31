# Security policy

## Supported versions and private reports

Maintainers support the current deployment and the latest version on `master`. Use GitHub's [private vulnerability report](https://github.com/Pactap/dev-eval-calculator/security/advisories/new). Include the affected build, operating mode, impact and steps using synthetic data. Remove passkeys, request headers, real employee identifiers, reports and ledger exports from examples. We aim to acknowledge reports within a few business days.

## Where information goes

| Data | Storage and visibility |
| --- | --- |
| Evaluation dates, sprint inputs, scores, locked results and report details | Drafts stay in browser memory. A shared Admin export archives the issued data for that developer. Some identifying fields also appear in holiday records and downloads. |
| Theme, rules and calendars | Browser local storage under `theme` and `devEvalConfig.v1`. In shared mode anyone with the Worker URL can read the configuration, including holiday names. Keep sensitive information out of all configuration fields. |
| Restricted holiday usage | Local mode uses `rhLedger.v1` in browser local storage. Shared mode stores records in a Durable Object after a one-time import from KV and loads the full ledger into memory after Admin unlock. The shared client does not automatically upload a local ledger. |
| PDFs and JSON exports | Files created in the browser. Copies can remain on disk after locking or closing the page. Protect employee reports and developer usage exports as personnel data. |
| Shared personnel records | The private Durable Object holds directory and employment history, issued PDFs, structured evaluation snapshots, feedback and decisions. All shared Admin passkey holders have access to all people. |
| Report signatures | Shared mode stores a signing key pair and detached signatures indexed by SHA-256 fingerprint in the Durable Object. Local mode stores each signature and public key under `devEvalPdf.v1.<fingerprint>` in the original browser profile. |

Shared usage requires an eligible directory record. Standalone usage prefers a normalized Employee ID. When no usable ID exists, the developer's name can become the ledger key. With neither identifier, a selection stays in the current evaluation only. A record can include the holiday date, employee ID, holiday name, sprint name and quarter label. Changing the report details does not automatically reassign an existing record.

## Report verification

Anyone can export unsigned reports. Choosing Admin at export uses the current unlocked session. Signed-out users must authenticate. The confirmation shows what will be signed and, in shared mode, saved. The Worker still authenticates each private request. A successful login opens Admin access in the current tab. The calculator signs the selected report and checks the signature before download. If signing fails, the download stops. **Verify PDF** works without unlocking. Public verification sends only a 32-character report ID, a SHA-256 fingerprint or both. The ID is derived from random bytes and printed before the PDF is hashed. Its registry entry is written atomically with the signed archive. Shared Admin issuance sends and archives the PDF, filename and evaluation snapshot. Unsigned and local-only exports stay on the device.

A scan confirms registration of the displayed ID. A QR can be copied. Only choosing the file checks its complete contents against the registered fingerprint. The Worker checks structured scores and the exact bytes, but cannot independently prove that an Admin-supplied PDF renders those scores or identify an individual signer. Verification does not disclose a report’s current approval or withdrawal status. Text printed on the PDF alone is not proof. A missing match can mean an unsigned or changed file, a different registry or missing records.

The shared signing key is separate from the Admin passkey. Restrict access to the Worker and Durable Object backups. Losing the verification key or signature records prevents checking earlier reports. Local checks depend on the original site and browser profile. Anyone controlling that profile can change local records, and clearing site data removes them.

## Access boundaries

- With no `VITE_CONFIG_API`, data stays local to that browser unless exported. Anyone with access to the browser profile can read or change its stored data. The interface requires Admin sign-in to record restricted holidays or enter manager feedback in either mode.
- With a Worker configured, the browser sends the entered passkey as `X-Passkey` for directory and archive requests, configuration writes and every ledger read or write. Use only a trusted HTTPS endpoint. Signing out clears the in-memory passkey, removes private records from the interface and restores the public evaluation as it was before sign-in. Downloaded files remain on the device.
- Only the Worker checks the shared credential. It grants access to all settings and every developer’s usage. There are no individual accounts or per-developer permissions. Rotate the old credential before enabling shared editing on this version.
- Local Admin stores a salted passphrase verifier in `devEvalAdmin.v1`. It guards the editing interface. It does not encrypt local data or protect it from someone who controls the browser.
- Browser origins must match the configured list. Clients without an Origin header still need the credential for protected routes. The Worker rate-limits protected requests and accepts JSON writes of up to 16 KiB per holiday operation or 1 MiB per replacement.
- The browser and Worker validate public settings against the same schema. Developer usage files cannot be imported as settings. Public text fields can still disclose information entered manually.
- A Durable Object serializes updates. Replacing settings or the full ledger requires a matching revision. Keep private backups before bulk imports and review old KV data before migration.

See the [Worker API and rollout guide](worker/README.md) for authentication, conflict handling and deployment order. Use the isolated browser tests for validation. The production build is configured for a live backend.
