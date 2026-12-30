# Summary first implementation plan

Use Superpowers subagent-driven development for the independent pieces of the [approved reporting design](../specs/2026-12-30-reporting-design.md). Keep the existing React, Chart.js and jsPDF stack and the current checkout. Leave all work uncommitted.

## Review focus

Check that zero bases never yield an infinite forecast, a draft cannot affect provisional insights, negative contributions remain visible, long notes stay in the PDF, and verification links contain no user data.

## Shared contract

The existing PDF data object gains insights, with drivers as an array of {label, delta}, explanation, comparison, growth, consistency, recovery, forecast and review as plain strings, warnings as an array of strings and captions as seven strings in chart order. reportMeta gains observations and goals. verificationUrl and verificationQr are optional strings for shared Admin signatures. Use reportInsights({sprints, sprintResults, completed, quarterBase, totalWorkingDays}) with completed containing only eligible sprint objects. Both views consume reportCharts(sprintResults, sprints, dark, opts) returning seven {title, config, empty} entries. A null config uses the empty message.

- [x] Test src/reportInsights.js against frozen snapshots, unequal bases, drafts and missing data with node --test tests/reportInsights.test.mjs. Implement the contract with no changes to scoring.
- [x] Test chart order, negative values and open labels, then share src/analyticsCharts.js between the React charts and PDF. Render the summary in src/components/ReportSummary.jsx.
- [x] Build the overview, two chart pages, optional notes and verification link in src/pdfReport.js. Inspect both PDF types, including long notes and empty states.
- [x] Integrate selection, validation and verification in src/App.jsx and the Reports panel. Exercise exports, signature validation and filtered charts via tests/admin.e2e.ts. Verify npm test, Worker tests, npm run build and npx e2e run.
