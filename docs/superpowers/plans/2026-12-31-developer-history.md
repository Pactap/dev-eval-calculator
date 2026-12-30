# Developer history implementation plan

> **For agentic workers:** Use superpowers:subagent-driven-development for the tasks below. Work locally in the current shared tree. The owner's instructions prohibit commits, pushes and deployments without asking.

**Goal** — Maintain a private six-field directory and consistent evaluation lifecycle, then save original Admin PDFs, compare versions and show historical performance without duplicating any sprint.

**Architecture** — Keep the existing React calculator and Worker with SQLite-backed SharedState. Use permanent developer keys, normalized employee IDs, one versioned plan per employee and date window, and immutable work and document snapshots. Support shared Admin sessions. Keep standalone local exports explicitly local. Preserve public unsigned exports and verification. Reuse Chart.js, jsPDF and Node tests.

**Review focus**
- A corrected employee number or legacy name must never relink someone else's history or annual leave.
- A sprint entered out of order must retain its planned days and frozen scoring basis.
- An export interrupted after storage must return the authoritative original on retry.
- A competing approval or withdrawn source must not double-count an evaluation.
- A missing denominator or incompatible score must not create misleading trends.

## Phase 1 · Directory and evaluation lifecycle

### 1. Directory and private operations
- [x] Start with failing tests in worker/directory.test.mjs for normalized collisions, inactive aliases, access, stale writes and rehire.
- [x] Implement worker/directory.js and the authenticated /developers routes in worker/worker.js. Store firstName, lastName, empId, email, designation, doj, permanent id, revision, active state and effective history. Preserve original ID reservations. Reconcile usage safely.
- [x] Run node --test worker/directory.test.mjs and existing Worker tests. Review the private/public boundary.

### 2. Evaluation rules
- [x] Write tests/lifecycle.test.mjs for out-of-order, shared endpoints, mid-period hires, frozen rules, blank versus explicit zero, overlap and complete coverage. Confirm failure.
- [x] Add src/lifecycle.js for a shared eligibility and approval check, deterministic snapshot, scope and resume helpers. Inputs include the selected developer, dated plan, sprint observations, lock data and scoring basis. Use the current score functions for all three entry paths.
- [x] Verify node --test tests/lifecycle.test.mjs. Include individual and cumulative observations, direct and hybrid entry.

### 3. Admin experience
- [x] Provide failing synthetic coverage for same-name selection and switching context. Build src/components/DeveloperDirectory.jsx and its stylesheet. Use a searchable private picker, lifecycle actions, active and inactive records and clear states.
- [x] Integrate src/configStore.jsx, src/App.jsx, ReportTools, DevUsagePanel and related components. Require selection for shared Admin exports and claims, protect unsaved edits and clear private state on lock. Keep manual public entry. Add individual sprint alongside existing progress and full modes.
- [x] Review integration and rerun unit tests and build before phase two.

## Phase 2 · Report archive and historical analytics

### 4. Archive, duplicate resolution and official selections
- [x] Start worker/archive.test.mjs with storage failure, retry, stale comparisons, legacy verification, changed work, version and overlapping decision cases. Confirm missing behavior.
- [x] Add private Worker archive operations in worker/archive.js, worker/storage.js and worker/worker.js. Bind to developer and plan revisions. Store exact bytes with fingerprints, bounded snapshots and private history. Preserve old verification and stop new fingerprint-only issuance in shared mode. Commit a complete archive record before downloading. Exclude volatile metadata from duplicate detection.
- [x] Exercise atomic updates and official decisions. Permit one explicitly confirmed full or complete approved sprint set per period. Compare and confirm replacements. Preserve prior records and allow reasoned withdrawal.

### 5. History, continuation and trends
- [x] Add tests for weighted comparisons, incomparable rules and missing or withdrawn observations. Implement src/history.js and a private history and performance panel with filtered versions, source details, download, resume, comparison and approval actions.
- [x] Integrate export, retry, history and resume into App. Scope feedback and prevent cross-employee data leakage. Exercise partial-to-full continuation, lost-response retries and stale writes with isolated tests.
- [x] Verify the charts, history and public/private boundaries. Update release metadata, usage and recovery documentation. Review changed code independently.

### 6. Final verification
- [x] At export, offer General user or Admin. Require a fresh passkey for each Admin export, verify the directory match and offer Save and download.
- [x] Update tests/admin.e2e.ts, tests/holidays.e2e.ts, tests/workspace.e2e.ts and tests/history.e2e.ts using the existing tests/serve.mjs with isolated synthetic cases. Verify original and changed PDF behavior.
- [x] Run node --test tests/*.test.mjs worker/*.test.mjs, npm run build and browser tests with three workers and one worker, retries disabled. Check git diff --check, scope and remaining limitations. No production data or deployment.
