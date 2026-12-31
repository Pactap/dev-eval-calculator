import test from "node:test";
import assert from "node:assert/strict";
import { getBand } from "../src/utils.js";
import { validateConfig, reviveConfig } from "../src/configValidation.js";
import { computeSprintResult } from "../src/scoring.js";
import {
  importCompanyHolidays, importRestrictedPool, importDeveloperUsage,
  sampleCompanyHolidays, sampleRestrictedHolidays, sampleDeveloperUsage,
} from "../src/bulkIO.js";
import { DEFAULT_CONFIG, upgradeBands } from "../src/constants.js";

test("settings reject unrelated files, bulk datasets and mixed private data", () => {
  const usage = sampleDeveloperUsage();
  for (const file of [
    {}, { bandsVersion: 2 }, { unrelated: true }, sampleCompanyHolidays(), sampleRestrictedHolidays(),
    usage, usage.usage, { usage: usage.usage }, { ...DEFAULT_CONFIG, usage: usage.usage },
    { ...DEFAULT_CONFIG, ledger: importDeveloperUsage(usage) },
    JSON.parse('{"weights":{"ph":1},"__proto__":{}}'),
  ]) {
    assert.throws(() => reviveConfig(file));
  }
});

test("public settings reject unknown nested fields and malformed metadata", () => {
  const privateRow = { employeeId: "TEST1" };
  for (const patch of [
    { bandsVersion: privateRow }, { bandsVersion: 3 }, { weights: { ph: 1, constructor: 1 } },
    { plannedHoursBands: [{ ...DEFAULT_CONFIG.plannedHoursBands[0], ...privateRow }] },
    { codeQualityOptions: [{ label: "Good", multiplier: 1, ...privateRow }] },
    { restrictedHolidayPool: [{ date: "2026-03-06", label: "Holi", ...privateRow }] },
    { holidayNames: { TEST1: "Holi" } }, { holidayNames: { "2026-02-29": "Leap day" } },
  ]) {
    assert.throws(() => validateConfig({ ...DEFAULT_CONFIG, ...patch }));
  }
  assert.deepEqual(reviveConfig(JSON.parse(JSON.stringify(DEFAULT_CONFIG))), DEFAULT_CONFIG);
  assert.equal(reviveConfig({ bandsVersion: 1, weights: { ph: "0.3" } }).weights.ph, 0.3);
});

test("private usage rows cannot be republished through either calendar importer", () => {
  const { usage } = sampleDeveloperUsage();
  for (const parse of [importCompanyHolidays, importRestrictedPool]) {
    assert.throws(() => parse(usage));
  }
  assert.throws(() => importCompanyHolidays({ ...sampleCompanyHolidays(), usage }));
  assert.throws(() => importRestrictedPool({ ...sampleRestrictedHolidays(), type: "developerUsage" }));
  assert.equal(validateConfig(importCompanyHolidays(sampleCompanyHolidays())), true);
  assert.equal(validateConfig({ restrictedHolidayPool: importRestrictedPool(sampleRestrictedHolidays()) }), true);
});

test("settings import rejects bulk holiday objects and invalid dates", () => {
  for (const date of [{ date: "2026-01-01" }, "2026-02-30", "bad", null]) {
    assert.throws(() => validateConfig({ holidays: [date] }), /holidays/);
  }
});

test("exclusiveMax requires a boolean", () => {
  const band = { label: "Below", min: 0, max: 30, multiplier: 1, exclusiveMax: "false" };
  assert.throws(() => validateConfig({ plannedHoursBands: [band] }), /exclusiveMax/);
});

test("migration preserves renamed and re-ranged bands", () => {
  const custom = [
    { label: "Stretch", min: 91, max: 100, multiplier: 1 },
    { label: "71-80%", min: 72, max: 80, multiplier: 1 },
  ];
  assert.deepEqual(upgradeBands("efficiencyBands", custom), custom);
});

test("legacy migration preserves every shared neighbour, including duplicate thresholds", () => {
  const bands = [
    { label: "71-80%", min: 71, max: 80, multiplier: 1 },
    { label: "70% and Below", min: 0, max: 71, multiplier: 0 },
    { label: "Custom", min: 10, max: 71, multiplier: 1 },
  ];
  for (const rows of [bands, bands.toReversed()]) assert.deepEqual(upgradeBands("efficiencyBands", rows), rows);
});

test("invalid calendar dates are rejected for every holiday import", () => {
  const row = { date: "2026-02-29", employeeId: "TEST1", name: "Leap day" };
  assert.throws(() => validateConfig({ restrictedHolidayPool: [row] }), /YYYY-MM-DD/);
  for (const parse of [importCompanyHolidays, importRestrictedPool, importDeveloperUsage]) {
    assert.throws(() => parse([row]), /YYYY-MM-DD/);
  }
  assert.equal(validateConfig({ holidays: ["2028-02-29"] }), true);
});

test("missing grade gives no code quality credit until a valid selection", () => {
  const sprint = { workingDays: "5", completedHours: "10", codeQuality: "Renamed" };
  const result = computeSprintResult(sprint, 2, 6, DEFAULT_CONFIG);
  assert.equal(result.missingGrade, true);
  assert.equal(result.cqAch, 0);
  const updated = computeSprintResult({ ...sprint, codeQuality: "Good" }, 2, 6, DEFAULT_CONFIG);
  assert.equal(updated.missingGrade, false);
  assert.equal(updated.cqAch, 2.6);
});

test("saved numeric strings normalize before matching edges or migrating bands", () => {
  const cfg = reviveConfig({
    plannedHoursBands: [
      { label: "30-40", min: "30", max: "40", multiplier: "0.30" },
      { label: "Below 30", min: "0", max: "30", multiplier: "0" },
    ],
    weights: { ph: "0.5" },
    codeQualityOptions: [{ label: "Great", multiplier: "1.2" }],
  });
  assert.equal(getBand(30, cfg.plannedHoursBands).multiplier, 0.3);
  assert.equal(cfg.weights.ph, 0.5);
  assert.equal(cfg.weights.cq, DEFAULT_CONFIG.weights.cq);
  assert.equal(cfg.codeQualityOptions[0].multiplier, 1.2);
  cfg.plannedHoursBands[1].exclusiveMax = false;
  assert.equal(getBand(30, reviveConfig(cfg).plannedHoursBands).multiplier, 0);
});

test("only the bottom edge itself belongs to a positive-floor band", () => {
  const bands = [{ min: 5, max: 10 }, { min: 10, max: Infinity }];
  assert.equal(getBand(5, bands), bands[0]);
  assert.equal(getBand(0, bands), bands[1]);
});
