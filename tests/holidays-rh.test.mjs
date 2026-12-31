import test from "node:test";
import assert from "node:assert/strict";

// Minimal localStorage so the restricted-holiday ledger persists within the run.
globalThis.localStorage = (() => {
  let m = {};
  return {
    getItem: (k) => (k in m ? m[k] : null),
    setItem: (k, v) => { m[k] = String(v); },
    removeItem: (k) => { delete m[k]; },
    clear: () => { m = {}; },
  };
})();

import { countWorkingDays, isWeekend, effectiveCountStart, dayName, countWeekends } from "../src/utils.js";
import { summarizeAvailability } from "../src/availability.js";
import { devKeyOf, normalizeEmpId, canonicalEmpId, yearOf, rhUsage, recordRh, clearRh, rhConflicts } from "../src/restrictedHolidays.js";
import {
  exportCompanyHolidays, importCompanyHolidays,
  exportRestrictedPool, importRestrictedPool,
  exportDeveloperUsage, importDeveloperUsage,
  readImportText,
} from "../src/bulkIO.js";

/* ---------------- isWeekend ---------------- */

test("isWeekend flags Sat/Sun and clears weekdays", () => {
  assert.equal(isWeekend("2026-02-28"), true);  // Saturday
  assert.equal(isWeekend("2026-03-01"), true);  // Sunday
  assert.equal(isWeekend("2026-01-09"), false); // Friday
  assert.equal(isWeekend(""), false);
});

/* ---------------- restricted holiday excludes one sprint day ---------------- */

test("a restricted holiday removes exactly one productive day from a sprint", () => {
  assert.equal(countWorkingDays("2026-03-02", "2026-03-06"), 5);                     // Mon–Fri
  assert.equal(countWorkingDays("2026-03-02", "2026-03-06", ["2026-03-04"]), 4);     // RH on Wed
});

test("a weekend-dated holiday has no impact on productive days (counted once)", () => {
  // 2026-03-07 is a Saturday — already excluded, so adding it changes nothing.
  assert.equal(countWorkingDays("2026-03-02", "2026-03-06", ["2026-03-07"]), 5);
});

/* ---------------- summarizeAvailability ---------------- */

test("summarizeAvailability separates weekday vs weekend holidays and counts dilution", () => {
  const a = summarizeAvailability({
    quarterStart: "2026-01-01",
    quarterEnd: "2026-12-31",
    holidays: ["2026-02-28", "2026-01-09", "2026-02-28"], // Sat (no impact), Fri (impact), dup
    sprints: [
      { name: "Sprint 1", restrictedHoliday: "2026-03-13" }, // Friday
      { name: "Sprint 2", restrictedHoliday: "" },
    ],
  });
  assert.deepEqual(a.companyHolidays, [
    { date: "2026-01-09", name: "", weekend: false },
    { date: "2026-02-28", name: "", weekend: true },
  ]);
  assert.equal(a.weekendHolidays, 1);
  assert.equal(a.impactingHolidays, 1);
  assert.equal(a.restrictedHolidays.length, 1);
  assert.equal(a.restrictedHolidays[0].date, "2026-03-13");
  assert.equal(a.restrictedHolidays[0].sprintName, "Sprint 1");
  assert.equal(a.dilutedDays, 2); // 1 weekday holiday + 1 weekday restricted holiday
});

test("summarizeAvailability attaches company holiday names and restricted-holiday pool labels", () => {
  const a = summarizeAvailability({
    quarterStart: "2026-01-01",
    quarterEnd: "2026-12-31",
    holidays: ["2026-01-09"],
    holidayNames: { "2026-01-09": "Founders Day" },
    restrictedHolidayPool: [{ date: "2026-03-13", label: "Holi" }, { date: "2026-08-15", label: "Independence Day" }],
    sprints: [{ name: "Sprint 1", restrictedHoliday: "2026-03-13" }],
  });
  assert.equal(a.companyHolidays[0].name, "Founders Day");
  assert.equal(a.restrictedHolidays[0].label, "Holi");        // label resolved from the pool
  assert.equal(a.restrictedHolidays[0].date, "2026-03-13");
});

test("availability counts only restricted holidays within the period across years", () => {
  const a = summarizeAvailability({
    quarterStart: "2026-12-31", quarterEnd: "2027-01-04",
    sprints: ["2025-12-31", "2027-01-04", "2026-12-31", "2028-01-03"].map(restrictedHoliday => ({ restrictedHoliday })),
  });
  assert.deepEqual(a.restrictedHolidays.map(h => h.date), ["2026-12-31", "2027-01-04"]);
  assert.equal(a.dilutedDays, 2);
});

test("summarizeAvailability excludes holidays outside the quarter window", () => {
  const a = summarizeAvailability({
    quarterStart: "2026-04-01",
    quarterEnd: "2026-06-30",
    holidays: ["2026-01-09", "2026-05-01"], // only May 1 is in-window
    sprints: [],
  });
  assert.deepEqual(a.companyHolidays.map((h) => h.date), ["2026-05-01"]);
});

/* ---------------- ledger: one restricted holiday per dev per year ---------------- */

test("normalizeEmpId strips to alphanumeric, case-agnostic, trimmed", () => {
  assert.equal(normalizeEmpId("PT-1042"), "pt1042");
  assert.equal(normalizeEmpId("  pt 1042 "), "pt1042");
  assert.equal(normalizeEmpId("PT_1042"), "pt1042");
  assert.equal(normalizeEmpId(""), "");
});

test("canonicalEmpId upper-cases the normalized key so every variant displays alike", () => {
  for (const v of ["abs 100", "Abs100", "aBS_100", "aBs-100", "abs-100", "  ABS100 "]) {
    assert.equal(canonicalEmpId(v), "ABS100");
  }
  assert.equal(canonicalEmpId(""), "");
});

test("devKeyOf prefers normalized Employee ID, falls back to name, else empty", () => {
  assert.equal(devKeyOf({ empId: "PT-1042" }), "pt1042");     // special chars stripped
  assert.equal(devKeyOf({ empId: "  ", devName: "Jordan Rivera" }), "jordan rivera");
  assert.equal(devKeyOf({}), "");
});

test("dayName returns the weekday of an ISO date", () => {
  assert.equal(dayName("2026-03-06"), "Friday");
  assert.equal(dayName("2026-03-08"), "Sunday");
  assert.equal(dayName(""), "");
});

test("countWeekends counts Sat+Sun in a range (for the per-sprint breakdown)", () => {
  assert.equal(countWeekends("2026-03-02", "2026-03-13"), 2); // Mar 7 (Sat) + Mar 8 (Sun)
  assert.equal(countWeekends("2026-03-02", "2026-03-06"), 0); // Mon–Fri
  assert.equal(countWeekends("2026-03-07", "2026-03-08"), 2); // Sat + Sun
  assert.equal(countWeekends("2026-03-13", "2026-03-02"), 0); // reversed range
});

test("yearOf extracts the calendar year", () => {
  assert.equal(yearOf("2026-03-13"), "2026");
  assert.equal(yearOf(""), "");
});

test("rhConflicts: only a different date in the same slot conflicts", () => {
  assert.equal(rhConflicts(null, "2026-03-06"), false);                        // nothing recorded
  assert.equal(rhConflicts({ date: "2026-03-06" }, "2026-03-06"), false);      // same date -> idempotent
  assert.equal(rhConflicts({ date: "2026-03-06" }, "2026-08-28"), true);       // different date -> blocked
  assert.equal(rhConflicts({ date: "2026-03-06" }, ""), false);
});

test("ledger records, isolates by dev + year, and clears", () => {
  localStorage.clear();
  assert.equal(rhUsage("pt-1", "2026"), null);

  recordRh("pt-1", "2026", { date: "2026-03-13", sprintName: "Sprint 1" });
  assert.equal(rhUsage("pt-1", "2026").date, "2026-03-13");

  assert.equal(rhUsage("pt-1", "2027"), null); // a new calendar year is a fresh quota
  assert.equal(rhUsage("pt-2", "2026"), null); // a different developer is independent

  clearRh("pt-1", "2026");
  assert.equal(rhUsage("pt-1", "2026"), null); // released when un-marked
});

test("recordRh overwrites the same dev+year rather than stacking", () => {
  localStorage.clear();
  recordRh("pt-9", "2026", { date: "2026-03-13" });
  recordRh("pt-9", "2026", { date: "2026-06-05" }); // moved within the same year
  assert.equal(rhUsage("pt-9", "2026").date, "2026-06-05");
});

test("ledger releases only under the recorded key (guards the orphan/wrong-block bug)", () => {
  localStorage.clear();
  recordRh("a1", "2026", { date: "2026-03-16" });
  clearRh("a2", "2026");                            // wrong key (e.g. Employee ID edited) must NOT release a1
  assert.equal(rhUsage("a1", "2026").date, "2026-03-16");
  clearRh("a1", "2026");                            // the recorded key releases correctly
  assert.equal(rhUsage("a1", "2026"), null);
});

/* ---------------- effective count start (shared-boundary day) ---------------- */

test("effectiveCountStart skips a shared start-boundary day, else keeps the start", () => {
  assert.equal(effectiveCountStart("2026-03-16", "2026-03-16"), "2026-03-17"); // shared -> next day
  assert.equal(effectiveCountStart("2026-03-16", "2026-03-13"), "2026-03-16"); // not shared
  assert.equal(effectiveCountStart("2026-03-16", ""), "2026-03-16");           // first sprint
  assert.equal(effectiveCountStart("", "2026-03-13"), "");
});

test("a restricted holiday on a shared-boundary day would exclude nothing (why it is rejected)", () => {
  const start = "2026-03-16", prevEnd = "2026-03-16", end = "2026-03-27";
  const cs = effectiveCountStart(start, prevEnd);                 // 2026-03-17
  // The boundary day belongs to the previous sprint: marking it here removes no day.
  assert.equal(countWorkingDays(cs, end, [start]), countWorkingDays(cs, end));
  // A day the sprint actually owns does remove exactly one.
  assert.equal(countWorkingDays(cs, end, ["2026-03-18"]), countWorkingDays(cs, end) - 1);
});

/* ---------------- bulk JSON import / export ---------------- */

test("JSON file reads reject unreadable, empty and oversized files before an import", async () => {
  assert.equal(await readImportText(new Blob(["[]"])), "[]");
  await assert.rejects(readImportText(new Blob([" \n"])), /empty/);
  await assert.rejects(readImportText({ size: 8 * 1024 * 1024 + 1 }), /8 MiB/);
  await assert.rejects(readImportText({ size: 4, text: async () => { throw new Error("denied"); } }), /Could not read/);
});

test("bulk imports reject unknown file versions, invalid labels and inconsistent usage", () => {
  assert.throws(() => importCompanyHolidays({ version: 2, holidays: [] }), /version/);
  assert.throws(() => importCompanyHolidays([{ date: "2027-01-01", name: 4 }]), /Row 1/);
  const row = { date: "2027-01-01", employeeId: "TEST1" };
  assert.throws(() => importDeveloperUsage([{ ...row, year: "2026" }]), /year must match/);
  assert.throws(() => importDeveloperUsage([{ ...row, notes: "private" }]), /Unknown field/);
});

test("company holidays round-trip: export carries day+name, import restores dates+names", () => {
  const out = exportCompanyHolidays(["2026-03-10"], { "2026-03-10": "Company Day" });
  assert.equal(out.type, "companyHolidays");
  assert.deepEqual(out.holidays[0], { date: "2026-03-10", day: "Tuesday", name: "Company Day" });
  const back = importCompanyHolidays(out);
  assert.deepEqual(back.holidays, ["2026-03-10"]);
  assert.deepEqual(back.holidayNames, { "2026-03-10": "Company Day" });
});

test("restricted pool round-trip maps name<->label and dedupes by date", () => {
  const out = exportRestrictedPool([{ date: "2026-03-06", label: "Holi" }]);
  assert.deepEqual(out.restrictedHolidays[0], { date: "2026-03-06", day: "Friday", name: "Holi" });
  const back = importRestrictedPool({ restrictedHolidays: [{ date: "2026-03-06", name: "Holi" }, { date: "2026-03-06", name: "Dup" }] });
  assert.deepEqual(back, [{ date: "2026-03-06", label: "Holi" }]);
});

test("importRestrictedPool requires a name and a valid date", () => {
  assert.throws(() => importRestrictedPool({ restrictedHolidays: [{ date: "2026-03-06" }] }), /name is required/);
  assert.throws(() => importRestrictedPool({ restrictedHolidays: [{ date: "nope", name: "X" }] }), /YYYY-MM-DD/);
});

test("developer usage round-trip canonicalizes employee id (uppercase) and rebuilds the ledger", () => {
  const ledger = { pt1042: { "2026": { date: "2026-03-06", name: "Holi", empId: "PT-1042" } } };
  const out = exportDeveloperUsage(ledger);
  assert.deepEqual(out.usage[0], { employeeId: "PT1042", date: "2026-03-06", day: "Friday", name: "Holi", year: "2026" });
  const back = importDeveloperUsage({ usage: [{ employeeId: "pt 1042", date: "2026-03-06", name: "Holi" }] });
  assert.equal(back.pt1042["2026"].date, "2026-03-06");
  assert.equal(back.pt1042["2026"].empId, "PT1042"); // stored canonical regardless of entered form
});

test("usage backups keep sprint context and legacy keys without inventing employee IDs", () => {
  const date = "2026-03-06";
  const context = { sprintName: "Sprint 3", quarterLabel: "Q1 2026" };
  const out = exportDeveloperUsage({
    pt1042: { 2026: { date, empId: " pt-1042 ", ...context, privateNote: "omit" } },
    "jordan rivera": { 2026: { date, empId: "", label: "Holi", ...context } },
  });
  assert.equal(out.usage.find(row => row.devKey === "jordan rivera").employeeId, undefined);
  assert.equal(JSON.stringify(out).includes("privateNote"), false);
  const back = importDeveloperUsage(JSON.parse(JSON.stringify(out)));
  assert.deepEqual(back.pt1042[2026], { date, empId: "PT1042", name: "", ...context });
  assert.deepEqual(back["jordan rivera"][2026], { date, name: "Holi", ...context });
  assert.deepEqual(exportDeveloperUsage(back), out);
  for (const parse of [importCompanyHolidays, importRestrictedPool]) assert.throws(() => parse(out.usage));
});

test("usage imports validate context and legacy keys while accepting old ID aliases", () => {
  const date = "2026-03-06";
  for (const id of [{ empId: "pt 1" }, { id: "PT-1" }]) {
    const ledger = importDeveloperUsage([{ date, ...id, label: "Holi" }]);
    assert.deepEqual(ledger.pt1[2026], { date, empId: "PT1", name: "Holi" });
  }
  for (const row of [
    { employeeId: "PT1", sprintName: {} }, { employeeId: "PT1", quarterLabel: 2 },
    { devKey: " " }, { devKey: "x".repeat(257) }, { employeeId: {} },
    { employeeId: 1 }, { employeeId: "Aα1" }, { employeeId: "A1", devKey: "legacy" },
  ]) assert.throws(() => importDeveloperUsage([{ date, ...row }]), /Row 1/);
  const legacy = importDeveloperUsage([{ date, devKey: "__proto__" }]);
  assert.equal(Object.hasOwn(legacy, "__proto__"), true);
  assert.equal(Object.prototype[2026], undefined);
});

test("importDeveloperUsage enforces one restricted holiday per developer per year", () => {
  const entry = { employeeId: "PT-1", date: "2026-03-06", sprintName: "First" };
  assert.throws(() => importDeveloperUsage([entry, { ...entry, employeeId: "PT1", sprintName: "Second" }]), /Row 2/);
  assert.throws(() => importDeveloperUsage({ usage: [
    { employeeId: "PT-1", date: "2026-03-06", name: "Holi" },
    { employeeId: "pt-1", date: "2026-06-05", name: "Raksha Bandhan" }, // same dev (normalized), same year
  ] }), /already has a 2026 restricted holiday/);
});

test("releasing an already empty slot is safe but cannot erase a replacement", () => {
  clearRh("absent", "2026", "2026-06-01");
  recordRh("absent", "2026", { date: "2026-06-02" });
  assert.throws(() => clearRh("absent", "2026", "2026-06-01"));
  assert.equal(rhUsage("absent", "2026").date, "2026-06-02");
});

test("damaged or inaccessible local usage must never be overwritten as empty", t => {
  const key = "rhLedger.v1";
  t.after(() => localStorage.clear());
  for (const raw of ["not json", "[]", "null", '{"test":{"2026":{"date":"2025-01-01"}}}']) {
    localStorage.setItem(key, raw);
    assert.throws(() => recordRh("new", "2026", { date: "2026-02-01" }), /damaged/);
    assert.equal(localStorage.getItem(key), raw);
  }
  t.mock.method(localStorage, "getItem", () => { throw new Error("blocked"); });
  assert.throws(() => clearRh("test", "2026"), /Allow browser storage/);
});

test("a failed local write must not report a successful release", t => {
  const original = Object.getOwnPropertyDescriptor(globalThis, "localStorage");
  Object.defineProperty(globalThis, "localStorage", { configurable: true, value: {
    getItem: () => '{"test":{"2026":{"date":"2026-06-01"}}}',
    setItem: () => { throw new Error("storage full"); },
  } });
  t.after(() => {
    if (original) Object.defineProperty(globalThis, "localStorage", original);
    else delete globalThis.localStorage;
  });
  assert.throws(() => clearRh("test", "2026", "2026-06-01"));
});
