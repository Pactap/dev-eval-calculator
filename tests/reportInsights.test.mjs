import test from "node:test";
import assert from "node:assert/strict";
import { DEFAULT_CONFIG } from "../src/constants.js";
import { computeSprintResult } from "../src/scoring.js";
import { reportInsights } from "../src/reportInsights.js";

function sprint(number, inputs = {}, config = DEFAULT_CONFIG) {
  const row = {
    number, locked: true, workingDays: 5, codeQuality: "Satisfactory",
    completedHours: 12, assignedTickets: 10, closedTickets: 8, ...inputs,
  };
  const result = computeSprintResult(row, 2, 6, config);
  return { ...row, result, lockedResult: row.locked ? result : null };
}

function insights(sprints, overrides = {}) {
  return reportInsights({
    sprints, sprintResults: sprints.map(s => s.result),
    completed: sprints.filter(s => s.locked && !s.result.leaks),
    quarterBase: 90, totalWorkingDays: 45, ...overrides,
  });
}

const first = sprint(1); // 4.8 / 10
const second = sprint(2, { workingDays: 10, completedHours: 60, closedTickets: 10 }); // 26.8 / 20

test("the shared parameter caption explains gaps only for included sprints without closures", () => {
  const zero = sprint(3, { closedTickets: 0 });
  assert.match(insights([first, zero]).captions[4], /No closed tickets.*Issue Persistence.*worst band/);
  assert.doesNotMatch(insights([first, sprint(4, { workingDays: 0, closedTickets: 0 })]).captions[4], /No closed tickets/);
});

test("growth compares shares of base and the estimate weights completed sprints by base", () => {
  const report = insights([first, second]);
  assert.match(report.growth, /86(\.0+)? percentage points/);
  assert.match(report.consistency, /48(\.0+)?%.*134(\.0+)?%/);
  assert.match(report.forecast, /estimat.*94\.80/i);
  assert.match(report.recovery, /58\.40/);
  assert.deepEqual(report.warnings, []);
  assert.equal(report.captions.length, 7);
  assert.match(report.captions[0], /14.*002|002.*14/);
  assert.match(report.captions[1], /1 of 2/);
  assert.match(report.captions[2], /multiplier|[0-9]x/);
  assert.match(report.captions[3], /15\.2/);
  assert.match(report.captions[4], /100(\.0+)?%/);
  assert.match(report.captions[5], /72.*90/);
  assert.match(report.captions[6], /18.*20/);
});

test("drafts and partial sprints inform the full review but never the completed-sprint figures", () => {
  const draft = sprint(3, { locked: false, closedTickets: 7 });
  const partial = sprint(4, { workingDaysInQuarter: 2 });
  const full = insights([first, second, draft, partial]);
  const provisional = insights([first, second]);
  for (const key of ["growth", "consistency", "forecast", "recovery"]) {
    assert.equal(full[key], provisional[key]);
  }
  assert.match(full.review, /003.*7.*10/);
  assert.match(full.comparison, /Locked.*33\.52.*34\.00.*Open.*4\.80.*10\.00/);
  assert.equal(provisional.comparison, provisional.growth);
  assert.match(full.warnings.join(" "), /open/i);
  assert.match(full.warnings.join(" "), /partial|outside/i);
  assert.doesNotMatch(JSON.stringify(provisional), /003|004|draft/i);
});

test("drivers use frozen allocations and preserve penalties even when weights vary", () => {
  const penalty = sprint(3, { codeQuality: "Poor" }, {
    ...DEFAULT_CONFIG, weights: { ph: 0, cq: 0.8, eff: 0, ip: 0.2 },
  });
  const report = insights([first, penalty]);
  assert.deepEqual(report.drivers.map(d => d.delta), [-2.8, -10.4, -2.4, 1]);
  assert.match(report.explanation, /Code quality/i);
  assert.match(report.captions[3], /-0\.4/);
  assert.equal(insights([first]).drivers.length, 3);
});

test("no activity and invalid bases never produce estimates or misleading data", () => {
  const empty = sprint(1, { completedHours: 0, assignedTickets: 0, closedTickets: 0 });
  assert.match(insights([empty]).warnings.join(" "), /no activity/i);
  for (const report of [
    insights([]), insights([empty]), insights([sprint(1, { workingDays: 0 })]),
    insights([first], { quarterBase: 0 }), insights([first], { totalWorkingDays: 0 }),
    insights([first], { completed: [{ ...first, lockedResult: { ...first.result, total: NaN } }] }),
  ]) {
    assert.doesNotMatch(JSON.stringify(report), /NaN|Infinity|undefined/);
    assert.doesNotMatch(report.forecast, /\d/);
    assert.ok(report.warnings.length);
    assert.ok(report.captions.every(c => c.length));
  }
});

test("a single completed sprint cannot show growth and points needed never turn negative", () => {
  const report = insights([second], { quarterBase: 25 });
  assert.match(report.growth, /two|2 completed/i);
  assert.match(report.consistency, /two|2 completed/i);
  assert.match(report.recovery, /met|reached/i);
});

test("a changed quarter allocation cannot silently replace previously earned points in the estimate", () => {
  const report = insights([second], { quarterBase: 10, totalWorkingDays: 10 });
  assert.match(report.forecast, /unavailable/i);
  assert.match(report.warnings.join(" "), /rate/i);
});

test("equal rates are stable across unequal bases and only the latest pair sets growth", () => {
  const third = sprint(3, { workingDays: 10, completedHours: 24 }); // 9.6 / 20
  assert.match(insights([first, third]).growth, /unchanged.*48%/);
  const { growth, consistency } = insights([second, first, third]);
  assert.match(growth, /001.*003.*unchanged/);
  assert.match(consistency, /48%.*134%/);
  assert.match(insights([second, first]).growth, /down 86/);
});

test("growth follows completion dates even when the later sprint was entered first", () => {
  const rows = [{ ...second, endDate: "2026-01-16" }, { ...first, endDate: "2026-01-09" }];
  assert.match(insights(rows).growth, /001.*002.*up 86/);
  assert.equal(rows[0].number, 2);
});

test("data gaps prompt a review and incomplete snapshots cannot generate a forecast", () => {
  const missing = sprint(1, { codeQuality: "", assignedTickets: 0, closedTickets: 0 });
  const { warnings, forecast } = insights([missing]);
  assert.match(warnings.join(" "), /grade/i);
  assert.match(warnings.join(" "), /no assigned/i);
  assert.match(forecast, /unavailable/i);
  const broken = { ...second, result: { ...second.result, total: NaN, bp: Infinity } };
  broken.lockedResult = broken.result;
  const report = insights([first, broken]);
  assert.match(report.forecast, /unavailable/i);
  assert.doesNotMatch(JSON.stringify(report), /NaN|Infinity|undefined/);
});
