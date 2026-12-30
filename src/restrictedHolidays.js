// Per-developer, per-calendar-year ledger of restricted (optional) holidays.
// A developer may take at most ONE restricted holiday per calendar year; this
// ledger remembers what was claimed so a second one is prevented across separate
// evaluations in local mode. Shared mode uses the Worker instead.

const LEDGER_KEY = "rhLedger.v1";

// localStorage is absent in Node (tests) and SSR; degrade to an in-memory shim
// so the pure quota logic stays testable and never throws.
const memory = {};
function store() {
  try {
    if (typeof localStorage !== "undefined" && localStorage) return localStorage;
  } catch { /* access can throw in locked-down contexts */ }
  return {
    getItem: (k) => (k in memory ? memory[k] : null),
    setItem: (k, v) => { memory[k] = String(v); },
  };
}

export function loadLedger() {
  try {
    return JSON.parse(store().getItem(LEDGER_KEY)) || {};
  } catch {
    return {};
  }
}

export function saveLedger(ledger) {
  store().setItem(LEDGER_KEY, JSON.stringify(ledger));
}

/**
 * Normalize an Employee ID for use as a stable ledger key: trimmed, lower-cased,
 * and stripped to alphanumeric only (case-agnostic, no special characters), so
 * "PT-1042", "pt 1042" and "pt1042" all map to the same developer.
 */
export function normalizeEmpId(v) {
  return String(v || "").trim().toLowerCase().replace(/[^a-z0-9]/g, "");
}

export function isValidEmpId(value) {
  return typeof value === "string" && value.length <= 256 &&
    /^[A-Za-z0-9 -]+$/.test(value) && !!normalizeEmpId(value);
}

/**
 * Canonical display form of an Employee ID: the normalized key, upper-cased, so
 * every entered variant ("abs 100", "aBs-100", "Abs100") shows as "ABS100". "" if
 * the input has no alphanumerics (fall back to the developer name elsewhere).
 */
export function canonicalEmpId(v) {
  return normalizeEmpId(v).toUpperCase();
}

/** Per-developer key: normalized Employee ID preferred, else a trimmed name. "" if neither. */
export function devKeyOf(meta = {}) {
  const id = normalizeEmpId(meta.empId);
  const name = String(meta.devName || "").trim().toLowerCase().replace(/\s+/g, " ");
  return id || name || "";
}

/** Calendar year of an ISO date ("2026-03-14" -> "2026"). */
export function yearOf(iso) {
  return iso ? String(iso).slice(0, 4) : "";
}

/**
 * Does an existing ledger entry block recording `date` for that dev+year?
 * True only when the slot is already taken by a DIFFERENT date (one per year).
 * Pure, so the quota rule can be unit-tested independently of the UI.
 */
export function rhConflicts(existing, date) {
  return Boolean(existing && existing.date && date && existing.date !== date);
}

/** The restricted-holiday entry recorded for a developer + year, or null. */
export function rhUsage(devKey, year) {
  if (!devKey || !year) return null;
  const ledger = loadLedger();
  return (ledger[devKey] && ledger[devKey][year]) || null;
}

/** Record (or overwrite) the developer's restricted holiday for a year. */
export function recordRh(devKey, year, entry, previous) {
  if (!devKey || !year) return;
  const ledger = loadLedger();
  if (previous) removeEntry(ledger, previous.devKey, previous.year, previous.date, true);
  if (previous && rhConflicts(ledger[devKey]?.[year], entry.date)) throw new Error("Restricted holiday already used.");
  const updated = { ...ledger, [devKey]: { ...ledger[devKey], [year]: entry } };
  saveLedger(updated);
  return updated;
}

function removeEntry(ledger, devKey, year, date, moving = false) {
  const entries = Object.hasOwn(ledger, devKey) && ledger[devKey];
  if (!moving && !entries?.[year]) return;
  if (date && entries?.[year]?.date !== date) throw new Error("Holiday record changed. Check Developer usage in Admin.");
  delete entries[year];
  if (!Object.keys(entries).length) delete ledger[devKey];
}

export function clearRh(devKey, year, date) {
  if (!devKey || !year) return;
  const ledger = loadLedger();
  removeEntry(ledger, devKey, year, date);
  saveLedger(ledger);
  return ledger;
}
