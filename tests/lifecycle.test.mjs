import test from "node:test";
import assert from "node:assert/strict";
import { generateSprintPeriods, evaluationEndFrom } from "../src/utils.js";
import { createSprint, DEFAULT_CONFIG } from "../src/constants.js";
import {
  approvalError, assembleSnapshots, eligibleDays, makeSnapshot, samePlan, reportDays, recheckSnapshot,
  normalizeFeedback, observations, resumeSprints, scoringBasis,
} from "../src/lifecycle.js";

const developer = {
  id: "d1", revision: 1, empId: "001", firstName: "Asha", lastName: "Rao",
  email: "private@example.org", designation: "Developer", doj: "2026-01-01",
  intervals: [{ start: "2026-01-01", end: null }],
};
const period = {
  developer, quarterStart: "2026-04-06", quarterEnd: "2026-04-17", quarterLabel: "Q1",
  quarterBase: 90, dailyCapacity: 6, config: DEFAULT_CONFIG,
};
const first = createSprint({ startDate: period.quarterStart, endDate: "2026-04-10",
  completedHours: "20", assignedTickets: "4", closedTickets: "5", locked: true });
const last = createSprint({ number: 2, startDate: first.endDate, endDate: period.quarterEnd,
  completedHours: "22.5", locked: true });
const sprints = [first, last];
const full = (rows = sprints, changes = {}) => makeSnapshot({ ...period, sprints: rows, scope: "full", ...changes });
const one = row => full(sprints, { included: [row], scope: "sprint" });
const roundTrip = obj => JSON.parse(JSON.stringify(obj));
const today = "2026-04-18";

test("finite sprint scores cannot overflow the stored report total", () => {
  const rows = ["2026-04-06", "2026-04-07"].map((date, i) => createSprint({
    startDate: date, endDate: date, number: i + 1, completedHours: "6",
    assignedTickets: "1", closedTickets: "2", locked: true,
  }));
  assert.throws(() => full(rows, { quarterBase: 1.5e308, quarterEnd: rows[1].endDate }), /Report totals exceed/);
});

test("observation parsing accepts fractional hours and rejects long malformed input", () => {
  assert.equal(observations({ completedHours: ".5e1" }, true).completedHours, "5");
  assert.throws(() => observations({ completedHours: "7".repeat(100000) + "x" }), /non-negative/);
});

test("manager feedback matches visible lines without hiding invalid input or rewriting originals", () => {
  const feedback = { observations: "  Delivery  notes\r\n\r\n\r\nReview  ", goals: "  \t " };
  assert.deepEqual(normalizeFeedback(feedback), { observations: "Delivery  notes\n\nReview", goals: "" });
  assert.throws(() => normalizeFeedback({ goals: " ".repeat(601) }), /Invalid report text/);
  assert.throws(() => normalizeFeedback({ observations: 0 }), /Invalid report text/);
  const legacy = full(sprints, { feedback });
  assert.deepEqual(recheckSnapshot(legacy, developer).feedback, feedback);
});

test("multi-year progress resumes with the original dates, scores and open work", () => {
  const range = { quarterStart: "2026-01-01", quarterEnd: "2028-12-31" };
  const rows = generateSprintPeriods(range.quarterStart, range.quarterEnd, 15)
    .map((s, i) => createSprint({ ...s, locked: i < 33, completedHours: i < 40 ? "6" : "" }));
  const report = full(rows, range);
  assert.equal(report.plan.slots.length, 79);
  assert.deepEqual(recheckSnapshot(report, developer), report);
  assert.deepEqual(full(resumeSprints(report), range), report);
  assert.ok(JSON.stringify(report).length < 256 * 1024);
  assert.throws(() => full(rows, { ...range, quarterEnd: "2029-01-01" }), /1,096/);
  assert.equal(generateSprintPeriods("2025-01-01", "9999-12-31").length, 0);
});

test("a long frozen plan stores its calendar once and restores individual leave on resume", () => {
  const quarterStart = "2026-01-01", quarterEnd = "2028-12-31";
  const holidays = eligibleDays(quarterStart, quarterEnd, []).filter((_, i) => i % 8 === 0);
  const date = "2026-01-02";
  const config = { ...DEFAULT_CONFIG, holidays, restrictedHolidayPool: [{ date }] };
  const plan = { quarterStart, quarterEnd, config, quarterLabel: "Multi-quarter" };
  const rows = generateSprintPeriods(quarterStart, quarterEnd, 15).map((s, i) =>
    createSprint({ ...s, completedHours: "42", locked: true, restrictedHoliday: i ? "" : date }));
  const report = full(rows, plan);
  assert.ok(Buffer.byteLength(JSON.stringify(report)) < 256 * 1024);
  assert.equal(approvalError(report, "2029-01-01"), "");
  assert.deepEqual(recheckSnapshot(report, developer), report);
  const resumed = resumeSprints(report);
  assert.deepEqual(resumed[0].sprintHolidays, [...holidays, date]);
  assert.deepEqual(resumed[1].sprintHolidays, holidays);
  assert.deepEqual(full(resumed, plan), report);
  assert.deepEqual(full().sprints[0].sprintHolidays, []);
});

test("out of order, direct, progress and resumed work agree on exact days and unrounded results", () => {
  const direct = full();
  const later = roundTrip(one(last));
  assert.equal(later.sprints[0].sharesStartBoundary, true);
  assert.deepEqual(later.sprints[0].days, ["2026-04-13", "2026-04-14", "2026-04-15", "2026-04-16", "2026-04-17"]);
  assert.equal(later.summary.tb, 45);
  assert.equal(JSON.stringify(later).includes("private@example"), false);
  assert.equal(later.sprints[0].id, undefined);
  assert.equal(approvalError(later, today), "");
  assert.equal(assembleSnapshots([later], "progress").scope, "progress");
  const resumed = resumeSprints(later);
  assert.equal(resumed[0].completedHours, "");
  assert.equal(resumed[1].completedHours, "22.5");
  assert.deepEqual(full([first, resumed[1]]).summary, direct.summary);
  assert.deepEqual(assembleSnapshots([later, roundTrip(one(first))]).summary, direct.summary);
  assert.equal(direct.sprintResults[0].effM, 1.3);
  assert.deepEqual(roundTrip(recheckSnapshot(roundTrip(direct), developer)), roundTrip(direct));
  const progress = full(sprints, { scope: "progress", included: [last, first] });
  assert.deepEqual(progress.sprintResults, direct.sprintResults);
  assert.match(approvalError(progress, today), /progress/i);
  assert.equal(approvalError(direct, today), "");
});

test("hire, employment gap and restricted leave reduce allocation but retain company rate", () => {
  const person = { ...developer, doj: "2026-04-08", intervals: [
    { start: "2026-04-08", end: "2026-04-09" }, { start: "2026-04-15", end: null },
  ] };
  assert.equal(eligibleDays(period.quarterStart, period.quarterEnd, [], person).length, 5);
  const config = { ...DEFAULT_CONFIG, restrictedHolidayPool: [{ date: "2026-04-15" }] };
  const snapshot = full([first, { ...last, restrictedHoliday: "2026-04-15" }], { developer: person, config });
  assert.equal(snapshot.dailyRate, 9);
  assert.equal(snapshot.summary.tb, 36);
  assert.equal(snapshot.summary.rw, 0);
  assert.equal(approvalError(snapshot, today), "");
  assert.throws(() => full([first, { ...last, restrictedHoliday: "2026-04-14" }], { developer: person, config }), /holiday/i);
});

test("a complete set can skip only documented zero-day slots with no work", () => {
  const person = { ...developer, doj: "2026-04-13", intervals: [{ start: "2026-04-13", end: null }] };
  const hired = { developer: person };
  const partial = full(sprints, { ...hired, included: [last], scope: "sprint" });
  const assembled = assembleSnapshots([partial]);
  assert.match(assembled.plan.slots[0].exclusionReason, /employment/i);
  assert.equal(approvalError(assembled, today), "");
  const blank = createSprint({ startDate: first.startDate, endDate: first.endDate });
  assert.equal(approvalError(full([blank, last], hired), today), "");
  assert.match(approvalError(full(sprints, hired), today), /allocation/i);
  assert.throws(() => full([{ ...blank, exclusionReason: "skip" }, last], { included: [last] }), /coverage/i);
  assert.throws(() => assembleSnapshots([one(last)]), /coverage/i);
});

test("boundary crossings retain whole sprint hours but cannot qualify individually", () => {
  const earlier = { ...first, startDate: "2026-04-03" };
  const draft = full([earlier, last]);
  assert.equal(draft.sprintResults[0].ah, 36);
  assert.equal(draft.sprintResults[0].bp, 45);
  assert.equal(approvalError(draft, today), "");
  const single = full([earlier, last], { included: [earlier], scope: "sprint" });
  assert.match(approvalError(single, today), /outside/i);
});

test("approval needs reviewed elapsed work, explicit zero, positive allocation and exact coverage", () => {
  const blank = { ...last, completedHours: "" };
  assert.match(approvalError(full([first, blank]), today), /zero/i);
  assert.equal(approvalError(full([first, { ...blank, zeroConfirmed: true }]), today), "");
  assert.match(approvalError(full([first, { ...last, locked: false }]), today), /lock/i);
  assert.match(approvalError(one(last), last.endDate), /ended|elapsed|before/i);
  assert.match(approvalError(full(), last.endDate), /period/i);
  assert.throws(() => full(sprints, { quarterLabel: "  " }), /quarter/i);
  assert.throws(() => full(sprints, { config: { weights: { ph: 0.3 } } }), /weight/i);
  const grades = DEFAULT_CONFIG.codeQualityOptions;
  assert.throws(() => full(sprints, { config: { ...DEFAULT_CONFIG, codeQualityOptions: [...grades, grades[0]] } }), /unique name/);
  assert.match(approvalError(full([first]), today), /missing|cover/i);
  assert.match(approvalError(full([{ ...first, endDate: "2026-04-09" }, { ...last, startDate: "2026-04-13" }]), today), /cover/i);
  assert.throws(() => full([first, { ...last, startDate: "2026-04-09", endDate: "2026-04-15" }]), /overlap/i);
  assert.throws(() => assembleSnapshots([one(first), one(first)]), /duplicate|once/i);
  const outside = { ...last, startDate: "2026-04-20", endDate: "2026-04-22" };
  assert.match(approvalError(full([outside]), "2026-05-01"), /allocat|outside/i);
});

test("reject stale locks, conflicting plans, malformed observations and tampered stored scores", () => {
  const lockBasis = scoringBasis(period);
  const config = { ...DEFAULT_CONFIG, holidays: ["2026-04-14"] };
  assert.throws(() => full([{ ...first, lockBasis }, last], { config }), /basis|lock/i);
  const different = full(sprints, { dailyCapacity: 7, scope: "sprint", included: [last] });
  assert.throws(() => assembleSnapshots([one(first), different]), /plan/i);
  for (const assignedTickets of ["-1", "NaN", "3.5", "3x", false]) {
    assert.throws(() => full([{ ...first, assignedTickets }, last]), /ticket/i);
  }
  const stale = roundTrip(full());
  stale.sprints[0].lockedResult.total = 500;
  assert.throws(() => recheckSnapshot(stale, developer), /lock|score/i);
  const altered = roundTrip(full());
  altered.summary.ta = 900;
  assert.equal(recheckSnapshot(altered, developer).summary.ta, full().summary.ta);
  assert.throws(() => recheckSnapshot(altered, { ...developer, revision: 2 }), /developer/i);
});

test("six individual reports in reverse order reproduce direct and resumed full evaluations", () => {
  const quarterEnd = evaluationEndFrom(period.quarterStart);
  const rows = generateSprintPeriods(period.quarterStart, quarterEnd, 15).map((dates, index) =>
    createSprint({ ...dates, number: index + 1, completedHours: String(46 + index),
      assignedTickets: "8", closedTickets: "6", locked: true }));
  assert.equal(rows.length, 6);
  const direct = full(rows, { quarterEnd });
  const reports = rows.map(s => full(rows, { quarterEnd, scope: "sprint", included: [s] }));
  const assembled = assembleSnapshots(reports.reverse());
  const resumed = full(resumeSprints(assembled), { quarterEnd });
  for (const snapshot of [...reports, direct, assembled, resumed]) {
    assert.equal(approvalError(snapshot, "2026-07-15"), "");
  }
  assert.deepEqual(assembled, direct);
  assert.deepEqual(resumed, direct);
  assert.throws(() => assembleSnapshots(reports.slice(1)), /coverage/);
});

test("display-only changes keep a compatible plan and do not renumber signed originals", () => {
  const a = one(first);
  const b = full([{...first, number: 41}, {...last, number: 42}], {
    quarterLabel: "Q1 corrected", scope: "sprint", included: [{...last, number: 42}],
  });
  assert.equal(samePlan(a.plan, b.plan), true);
  assert.deepEqual(assembleSnapshots([a, b]).summary, full().summary);
  assert.deepEqual(assembleSnapshots([b, a]).summary, full().summary);
  assert.equal(b.sprints[0].number, 42);
  assert.equal(samePlan(a.plan, {...b.plan, dailyCapacity: 5}), false);
});

test("provisional work skips unfinished drafts, and still checks ownership of included dates", () => {
  const draft = createSprint({ number: 3 });
  const issue = (...plan) => full(plan, { scope: "progress", included: [first] });
  assert.deepEqual(issue(first, draft).sprints, one(first).sprints);
  const later = {...last, locked:false};
  assert.deepEqual(issue(first, later, {...draft, startDate:"2026-04-13",endDate:"2026-04-15"}).sprints, one(first).sprints);
  const future = { ...later, startDate: "2026-04-13" };
  assert.deepEqual(issue(first, future, { ...future, number: 3 }).sprints, one(first).sprints);
  assert.throws(() => issue(first, { ...first, number: 3, locked: false }), /overlap|plan/);
  assert.throws(() => issue(first, {...later,startDate:"2026-04-09"}), /overlap/);
  assert.throws(() => full([first,draft]), /valid/);
  assert.equal(one(last).sprints[0].sharesStartBoundary, true);
});

test("the preview and snapshot share the report's leave scope", () => {
  const date = "2026-04-14";
  const config = {...DEFAULT_CONFIG, restrictedHolidayPool:[{date}]};
  const rows = [first, {...last,restrictedHoliday:date}];
  for (const included of [[first],[rows[1]],rows]) {
    const saved = full(rows,{config,scope:"progress",included});
    assert.deepEqual(reportDays(period.quarterStart,period.quarterEnd,config.holidays,developer,included), saved.eligibleDates);
    assert.equal(saved.eligibleDates.includes(date), !included.includes(rows[1]));
  }
});
