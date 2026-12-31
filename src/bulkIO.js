// Pure JSON import/export for the admin-managed calendar data, so holidays, the
// restricted-holiday pool, and per-developer usage can be managed at scale by
// uploading / downloading files. Each row carries { date, day, name }; `day` is
// derived from the date on export and re-derived (not trusted) on import.

import { dayName, isISODate } from "./utils.js";
import { normalizeEmpId, canonicalEmpId, isValidEmpId } from "./restrictedHolidays.js";
import { checkFields } from "./configValidation.js";

// Allow room for indented JSON and exported row metadata beyond the stored document.
export async function readImportText(file) {
  if (file.size > 8 * 1024 * 1024) throw new Error("Choose a JSON file up to 8 MiB.");
  let text;
  try { text = await file.text(); }
  catch { throw new Error("Could not read this file. Check access and choose it again."); }
  if (!text.trim()) throw new Error("The selected file is empty. Choose a JSON export or a completed sample.");
  return text;
}

function calendarRows(json, type, key) {
  if (Array.isArray(json)) return json;
  if (!Array.isArray(json?.[key]) || (json.type !== undefined && json.type !== type)) {
    throw new Error(`Expected a ${type} file with a \`${key}\` array.`);
  }
  checkFields(json, ["type", "version", key], type);
  if (json.version !== undefined && json.version !== 1) throw new Error("Unsupported file version. Download a fresh sample.");
  return json[key];
}

/* ---------------- Company holidays ---------------- */
// config.holidays: string[]  +  config.holidayNames: { [date]: name }

export function exportCompanyHolidays(holidays = [], holidayNames = {}) {
  return {
    type: "companyHolidays",
    version: 1,
    holidays: [...new Set(holidays)].sort().map((date) => ({
      date, day: dayName(date), name: holidayNames[date] || "",
    })),
  };
}

export function importCompanyHolidays(json) {
  const arr = calendarRows(json, "companyHolidays", "holidays");
  const dates = new Set();
  const holidayNames = {};
  arr.forEach((e, i) => {
    const date = typeof e === "string" ? e : (e && e.date);
    if (!isISODate(date)) throw new Error(`Row ${i + 1}: date must be a real "YYYY-MM-DD".`);
    if (typeof e !== "string") checkFields(e, ["date", "day", "name"], `row ${i + 1}`);
    if (e.name !== undefined && typeof e.name !== "string") throw new Error(`Row ${i + 1}: name must be a string.`);
    dates.add(date);
    const name = e && typeof e.name === "string" ? e.name.trim() : "";
    if (name) holidayNames[date] = name;
  });
  return { holidays: [...dates].sort(), holidayNames };
}

/* ---------------- Restricted-holiday pool ---------------- */
// config.restrictedHolidayPool: [{ date, label }]

export function exportRestrictedPool(pool = []) {
  return {
    type: "restrictedHolidayPool",
    version: 1,
    restrictedHolidays: [...pool]
      .filter((e) => e && e.date)
      .sort((a, b) => a.date.localeCompare(b.date))
      .map((e) => ({ date: e.date, day: dayName(e.date), name: e.label || "" })),
  };
}

export function importRestrictedPool(json) {
  const arr = calendarRows(json, "restrictedHolidayPool", json?.restrictedHolidayPool ? "restrictedHolidayPool" : "restrictedHolidays");
  const seen = new Set();
  const pool = [];
  arr.forEach((e, i) => {
    const date = e && e.date;
    if (!isISODate(date)) throw new Error(`Row ${i + 1}: date must be a real "YYYY-MM-DD".`);
    checkFields(e, ["date", "day", "name", "label"], `row ${i + 1}`);
    const label = e && typeof e.name === "string" ? e.name.trim()
      : (e && typeof e.label === "string" ? e.label.trim() : "");
    if (!label) throw new Error(`Row ${i + 1}: a name is required for a restricted holiday.`);
    if (seen.has(date)) return;                              // dedupe by date
    seen.add(date);
    pool.push({ date, label });
  });
  pool.sort((a, b) => a.date.localeCompare(b.date));
  return pool;
}

/* ---------------- Developer usage (the restricted-holiday ledger) ---------------- */
// ledger: { [devKey]: { [year]: { date, name?, empId?, sprintName?, quarterLabel? } } }
const usageContext = ["sprintName", "quarterLabel"];

export function exportDeveloperUsage(ledger = {}) {
  const usage = [];
  Object.keys(ledger).forEach((devKey) => {
    const byYear = ledger[devKey] || {};
    Object.keys(byYear).forEach((year) => {
      const e = byYear[year] || {};
      const employeeId = canonicalEmpId(e.empId);
      // A legacy key can be a person's name. Never turn it into an Employee ID.
      const row = {
        ...(employeeId ? { employeeId } : { devKey }),
        date: e.date || "",
        day: e.date ? dayName(e.date) : "",
        name: e.name || e.label || "",
        year,
      };
      for (const field of usageContext) {
        if (typeof e[field] === "string") row[field] = e[field];
      }
      usage.push(row);
    });
  });
  usage.sort((a, b) => ((a.employeeId ?? a.devKey) + a.year).localeCompare((b.employeeId ?? b.devKey) + b.year));
  return { type: "developerUsage", version: 1, usage };
}

/* ---------------- Sample templates (multi-entry, for admins to follow) ---------------- */

const SAMPLE_COMPANY = [
  ["2026-01-01", "New Year's Day"], ["2026-01-26", "Republic Day"], ["2026-08-15", "Independence Day"],
  ["2026-10-02", "Gandhi Jayanti"], ["2026-11-09", "Diwali"], ["2026-12-25", "Christmas"],
];
const SAMPLE_RESTRICTED = [
  ["2026-03-06", "Holi"], ["2026-04-03", "Good Friday"], ["2026-08-28", "Raksha Bandhan"], ["2026-11-10", "Bhai Dooj"],
];
const SAMPLE_USAGE = [
  ["PT-1042", "2026-03-06", "Holi"], ["PT-2087", "2026-08-28", "Raksha Bandhan"], ["ENG-315", "2026-04-03", "Good Friday"],
];

export const sampleCompanyHolidays = () => ({
  type: "companyHolidays", version: 1,
  holidays: SAMPLE_COMPANY.map(([date, name]) => ({ date, day: dayName(date), name })),
});
export const sampleRestrictedHolidays = () => ({
  type: "restrictedHolidayPool", version: 1,
  restrictedHolidays: SAMPLE_RESTRICTED.map(([date, name]) => ({ date, day: dayName(date), name })),
});
export const sampleDeveloperUsage = () => ({
  type: "developerUsage", version: 1,
  usage: SAMPLE_USAGE.map(([employeeId, date, name]) => ({ employeeId, date, day: dayName(date), name, year: date.slice(0, 4) })),
});

export function importDeveloperUsage(json) {
  const arr = calendarRows(json, "developerUsage", "usage");
  const ledger = Object.create(null);
  arr.forEach((e, i) => {
    const rawId = e?.employeeId ?? e?.empId ?? e?.id;
    const fields = ["employeeId", "empId", "id", "devKey"].filter(key => Object.hasOwn(e ?? {}, key));
    if (fields.length !== 1 || (fields[0] !== "devKey" && !isValidEmpId(rawId))) {
      throw new Error(`Row ${i + 1}: use one text employee ID with letters, digits, spaces or hyphens.`);
    }
    const employeeId = canonicalEmpId(rawId);
    const devKey = rawId === undefined ? e?.devKey : normalizeEmpId(employeeId);
    if (typeof devKey !== "string" || !devKey.trim() || devKey.length > 256) {
      throw new Error(`Row ${i + 1}: employeeId is required (1–256 alphanumeric characters).`);
    }
    const date = e && e.date;
    if (!isISODate(date)) throw new Error(`Row ${i + 1}: date must be a real "YYYY-MM-DD".`);
    const year = date.slice(0, 4);
    checkFields(e, [...fields, "date", "day", "year", "name", "label", ...usageContext], `Row ${i + 1}`);
    if (e.year !== undefined && e.year !== year && e.year !== Number(year)) throw new Error(`Row ${i + 1}: year must match the holiday date.`);
    const name = e.name ?? e.label ?? "";
    if (typeof name !== "string") throw new Error(`Row ${i + 1}: name must be a string.`);
    const entry = { date, name: name.trim() };
    if (employeeId) entry.empId = employeeId;
    for (const field of usageContext) {
      if (!Object.hasOwn(e, field)) continue;
      if (typeof e[field] !== "string") throw new Error(`Row ${i + 1}: ${field} must be a string.`);
      entry[field] = e[field];
    }
    ledger[devKey] ??= {};
    // Enforce the model on import: one restricted holiday per developer per year.
    if (ledger[devKey][year] && JSON.stringify(ledger[devKey][year]) !== JSON.stringify(entry)) {
      throw new Error(`Row ${i + 1}: ${employeeId || devKey} already has a ${year} restricted holiday (${ledger[devKey][year].date}). Only one per calendar year.`);
    }
    ledger[devKey][year] = entry;
  });
  return { ...ledger };
}
