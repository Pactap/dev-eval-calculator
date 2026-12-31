import test from "node:test";
import assert from "node:assert/strict";
import { DEFAULT_CONFIG, createSprint } from "../src/constants.js";
import { makeSnapshot } from "../src/lifecycle.js";
import { historyPeriods, comparePeriods, approvedSprints, validateHistory } from "../src/history.js";

function report(month, changes = {}) {
  const quarterStart = `2026-0${month}-01`, quarterEnd = `2026-0${month}-28`;
  const sprint = createSprint({ startDate: quarterStart, endDate: quarterEnd, locked: true,
    completedHours: "144", assignedTickets: "1", closedTickets: "1", ...changes });
  const snapshot = makeSnapshot({ quarterStart, quarterEnd, quarterLabel: "Q1", quarterBase: 90,
    developer: { id: "one", designation: "Developer", intervals: [{ start: "2025-01-01" }] },
    config: DEFAULT_CONFIG, dailyCapacity: 6, scope: "full", sprints: [sprint] });
  return { id: String(month), snapshot, version: 1 };
}
const confirm = r => ({ snapshot: r.snapshot, reportIds: [r.id] });

test("archive responses must belong to this developer and include complete snapshots and decisions", () => {
  const saved = { ...report(2), createdAt: "2026-03-01T00:00:00Z", workIds: ["1"], planVersion: 1,
    filename: "report.pdf", sha256: "a".repeat(64) };
  const period = { revision: 1, reports: [saved] };
  const history = { ...period, approved: [], official: [confirm(saved)], decisions: [] };
  assert.equal(validateHistory(period, "one", true), period);
  assert.equal(validateHistory(history, "one"), history);
  assert.throws(() => validateHistory(history, "another"), /incomplete/);
  for (const data of [period, null, { ...history, reports: [saved, saved] },
    { ...history, approved: ["missing"] }, { ...history, decisions: [null] },
    { ...history, official: [{ ...confirm(saved), reportIds: ["missing"] }] },
    { ...history, reports: [{ ...saved, createdAt: "invalid" }] }]) {
    assert.throws(() => validateHistory(data, "one"), /incomplete/);
  }
  saved.snapshot.sprintResults.length = 0;
  assert.throws(() => validateHistory(period, "one", true), /incomplete/);
});

test("resume requires exactly one matching plan slot per saved sprint, including in period previews", () => {
  const saved = { ...report(2), createdAt: "2026-03-01T00:00:00Z", workIds: ["1"], planVersion: 1,
    filename: "report.pdf", sha256: "a".repeat(64) };
  saved.snapshot.scope = "sprint";
  const draft = { number: 2, startDate: "2026-03-01", endDate: "2026-03-02", slotKey: "2026-03-01/2026-03-02" };
  saved.snapshot.plan.slots.push(draft, { ...draft, number: 3 });
  const history = { revision: 1, reports: [saved], approved: [], decisions: [], official: [] };
  assert.equal(validateHistory(history, "one"), history);
  for (const change of [
    s => { delete s.sprints[0].lockedResult; },
    s => { s.sprints[0].lockedResult.total += 5; },
    s => { s.sprints[0].locked = false; },
    s => { s.sprints[0].slotKey = "unknown"; },
    s => { s.plan.slots.shift(); },
    s => { s.plan.slots.push({ ...s.plan.slots[0], number: 4 }); },
    s => { s.sprints[0].number = 7; },
    s => { s.sprints[0].startDate = "2026-02-02"; },
    s => { s.scope = "full"; },
  ]) {
    const invalid = structuredClone(history);
    change(invalid.reports[0].snapshot);
    for (const periodOnly of [false, true]) {
      assert.throws(() => validateHistory(invalid, "one", periodOnly), /inconsistent/);
    }
  }
});

test("separate approved sprint results include only current selections in the requested periods", () => {
  const a = report(1), b = report(2), c = report(3);
  for (const r of [a, b, c]) r.snapshot.scope = "sprint";
  const reports = [c, b, { ...a, id: "withdrawn", withdrawn: true }, a, { ...b, id: "draft" }];
  const history = { reports, approved: ["1", "2", "3", "withdrawn"], official: [] };
  const periods = historyPeriods(history).slice(0, 2);
  const sprints = approvedSprints(history, periods);
  assert.deepEqual(sprints.map(s => s.id), ["1", "2"]);
  assert.equal(sprints[0].attainment, a.snapshot.summary.ta * 100 / a.snapshot.summary.tb);
  assert.equal(comparePeriods(periods).count, 0);
});

test("use the confirmed source once, leave draft and withdrawn periods as gaps and preserve review flags", () => {
  const first = report(1), draft = report(2), withdrawn = { ...report(3), withdrawn: true };
  const sprint = report(4);
  sprint.snapshot.scope = "sprint";
  draft.snapshot.scope = "progress";
  const replacement = { ...first, id: "new", version: 2 };
  const periods = historyPeriods({
    reports: [withdrawn, draft, sprint, replacement, first], approved: [sprint.id],
    official: [confirm(withdrawn), { ...confirm(first), needsReview: true }],
  });
  assert.deepEqual(periods.map(p => p.status), ["Needs review", "No official result", "Withdrawn", "No official result"]);
  assert.deepEqual(periods[0].sources, [first]);
  const comparison = comparePeriods(periods);
  assert.equal(comparison.count, 1);
  assert.equal(comparison.combined.earned, first.snapshot.summary.ta);
  assert.equal(comparison.change, null);
  assert.equal(comparePeriods(periods.slice(1)).combined, null);
});

test("sum unrounded points and workloads before calculating rates or percentage-point change", () => {
  const a = report(1), b = report(2, { assignedTickets: "10", closedTickets: "5", reopenedTickets: "2" });
  a.snapshot.summary.ta = a.snapshot.summary.tb = a.snapshot.plan.quarterBase = 10;
  b.snapshot.summary.ta = 45;
  b.snapshot.plan.config.plannedHoursBands[0].label = "Renamed";
  b.snapshot.plan.config.issuePersistBands[0].multiplier = 9; // inactive
  const { combined, change } = comparePeriods([a, b]);
  assert.equal(combined.earned, 55);
  assert.equal(combined.allocated, 100);
  assert.equal(combined.attainment, 55);
  assert.equal(change, -50);
  assert.equal(combined.closure, 600 / 11);
  assert.equal(combined.reopen, 200 / 6);
  assert.equal(combined.utilization, 120);
  assert.equal(combined.grades.get("Satisfactory"), 2);
  a.snapshot.summary.ta = -2.996;
  b.snapshot.summary.ta = 108.006;
  assert.equal(comparePeriods([a, b]).combined.earned, -2.996 + 108.006);
  assert.equal(comparePeriods([a]).combined.attainment, -29.96);
});

test("keep incompatible scores visible individually without pooling or suggesting improvement", () => {
  const a = report(1), b = report(2);
  b.snapshot.developer.designation = "Lead";
  b.snapshot.plan.dailyCapacity = 7;
  b.snapshot.plan.config.efficiencyBands.at(-1).exclusiveMax = false;
  b.snapshot.plan.config.codeQualityOptions[0].multiplier = 2;
  const result = comparePeriods([a, b]);
  assert.equal(result.combined, null);
  assert.equal(result.change, null);
  assert.deepEqual(result.differences.sort(), ["Code Quality", "Efficiency", "daily capacity", "role"]);
});

test("ambiguous boundary workloads and missing denominators never appear as measured zeroes", () => {
  const a = report(2, { startDate: "2026-01-30" });
  const b = report(3, { assignedTickets: "0", closedTickets: "0", completedHours: "0", zeroConfirmed: true });
  const { combined } = comparePeriods([a, b]);
  assert.equal(combined.excluded, 1);
  assert.equal(combined.closure, null);
  assert.equal(combined.reopen, null);
  assert.equal(combined.utilization, 0);
  assert.equal(combined.earned, a.snapshot.summary.ta);
  assert.equal(combined.allocated, 180);
  assert.equal(comparePeriods([a]).combined.utilization, null);
  assert.equal(comparePeriods([b]).combined.attainment, 0);
  a.snapshot.summary.tb = 0;
  assert.equal(comparePeriods([a]).combined, null);
});

test("compare code quality by grade mapping, independent of display order", () => {
  const a = report(1), b = report(2);
  const grades = b.snapshot.plan.config.codeQualityOptions;
  grades.reverse();
  assert.deepEqual(comparePeriods([a, b]).differences, []);
  [grades[0].label, grades[1].label] = [grades[1].label, grades[0].label];
  assert.deepEqual(comparePeriods([a, b]).differences, ["Code Quality"]);
});

test("a weekend beyond the cutoff still excludes whole-sprint volumes but keeps prorated points", () => {
  const row = report(2, { endDate: "2026-03-01" });
  assert.equal(row.snapshot.sprintResults[0].leaks, false);
  const {combined} = comparePeriods([row]);
  assert.equal(combined.excluded, 1);
  assert.equal(combined.assigned, 0);
  assert.equal(combined.earned, row.snapshot.summary.ta);
});
