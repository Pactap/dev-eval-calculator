/**
 * Find the matching reward band for a given value. A band covers (min, max]: a
 * value exactly on an edge shared by two bands belongs to the LOWER band, so 100%
 * efficiency is "91-100%", not "100%+". The lowest band has no band beneath it, so
 * it also keeps its own bottom edge (0% must not fall through to the fallback).
 * Exception: a band flagged `exclusiveMax` ("Below 30") stops short of its max, so
 * that edge belongs to the band above it (exactly 30% is "30-40").
 * The value is snapped to 6 decimals first: 2.4 of 6 hrs is exactly 40% but
 * computes to 40.00000000000001, which would otherwise jump an edge.
 */
export function getBand(value, bands) {
  if (!bands || bands.length === 0) return { label: "—", min: 0, max: 0, multiplier: 0 };
  const v = Math.round(value * 1e6) / 1e6;
  let floor = Infinity;
  let exclusiveEdge = false;
  for (const band of bands) {
    floor = Math.min(floor, band.min);
    if (band.exclusiveMax && v === band.max) exclusiveEdge = true;
  }
  for (const band of bands) {
    const fromMin = v > band.min || (v === band.min && (band.min === floor || exclusiveEdge));
    const toMax = band.exclusiveMax ? v < band.max : v <= band.max;
    if (fromMin && toMax) return band;
  }
  return bands[bands.length - 1];
}

/**
 * Convert a Date to a local "YYYY-MM-DD" string (matches <input type="date"> values).
 */
export function toISO(d) {
  const yyyy = d.getFullYear();
  const mm = String(d.getMonth() + 1).padStart(2, "0");
  const dd = String(d.getDate()).padStart(2, "0");
  return `${yyyy}-${mm}-${dd}`;
}

/**
 * Parse a "YYYY-MM-DD" string as a LOCAL-time date.
 * `new Date("2026-06-25")` parses as UTC midnight, which shifts the calendar
 * day in negative-UTC timezones; building from components keeps it local.
 */
export function parseLocalDate(str) {
  if (!str) return null;
  const [y, m, d] = str.split("-").map(Number);
  if (!y || !m || !d) return null;
  return new Date(y, m - 1, d);
}

// Date constructors roll impossible dates into the following month.
export function isISODate(value) {
  if (typeof value !== "string" || !/^\d{4}-\d{2}-\d{2}$/.test(value)) return false;
  const date = parseLocalDate(value);
  return date !== null && toISO(date) === value;
}

// Bound date iteration while a year is still being typed, including on imported plans.
export function validPeriod(start, end, maxDays = 1096) {
  return isISODate(start) && isISODate(end) && end >= start &&
    Date.parse(end) - Date.parse(start) < maxDays * 86400000;
}

/**
 * Count Saturdays + Sundays between two ISO date strings (inclusive). Used to show
 * the weekend portion of a sprint's non-working days.
 */
export function countWeekends(startStr, endStr) {
  const s = parseLocalDate(startStr);
  const e = parseLocalDate(endStr);
  if (!validPeriod(startStr, endStr)) return 0;
  let n = 0;
  const d = new Date(s);
  while (d <= e) {
    const day = d.getDay();
    if (day === 0 || day === 6) n++;
    d.setDate(d.getDate() + 1);
  }
  return n;
}

/**
 * True if an ISO "YYYY-MM-DD" date falls on a Saturday or Sunday (parsed local time).
 * Weekends are already non-productive, so a holiday landing on one has no scoring impact.
 */
export function isWeekend(str) {
  const d = parseLocalDate(str);
  if (!d) return false;
  const day = d.getDay();
  return day === 0 || day === 6;
}

/**
 * Count productive days between two date strings (inclusive):
 * weekdays (Mon–Fri) that are NOT in the holidays list.
 * @param {string[]} holidays - array of "YYYY-MM-DD" strings.
 */
export function countWorkingDays(startStr, endStr, holidays = []) {
  if (!validPeriod(startStr, endStr)) return 0;
  const s = parseLocalDate(startStr);
  const e = parseLocalDate(endStr);
  if (!s || !e || isNaN(s) || isNaN(e) || s > e) return 0;
  const holidaySet = holidays instanceof Set ? holidays : new Set(holidays);
  let count = 0;
  const d = new Date(s);
  while (d <= e) {
    const day = d.getDay();
    if (day !== 0 && day !== 6 && !holidaySet.has(toISO(d))) count++;
    d.setDate(d.getDate() + 1);
  }
  return count;
}

/**
 * Productive days of a sprint that fall inside the quarter window.
 * Returns the overlap of [sprintStart, sprintEnd] and [quarterStart, quarterEnd],
 * counting weekdays minus holidays. If the quarter window is not fully set,
 * falls back to the full sprint count (no clipping).
 */
export function countWorkingDaysInWindow(sprintStart, sprintEnd, quarterStart, quarterEnd, holidays = []) {
  if (!sprintStart || !sprintEnd) return 0;
  if (!quarterStart || !quarterEnd) return countWorkingDays(sprintStart, sprintEnd, holidays);
  // ISO date strings compare correctly with lexicographic max/min.
  const lo = sprintStart > quarterStart ? sprintStart : quarterStart;
  const hi = sprintEnd < quarterEnd ? sprintEnd : quarterEnd;
  if (lo > hi) return 0;
  return countWorkingDays(lo, hi, holidays);
}

export function downloadBlob(blob, filename) {
  let url;
  try {
    url = URL.createObjectURL(blob);
    const a = document.createElement("a");
    a.href = url;
    a.download = filename;
    a.click();
  } catch {
    throw new Error("Could not start the download. Check browser download permissions and retry.");
  } finally {
    if (url) setTimeout(() => URL.revokeObjectURL(url), 1000);
  }
}

export const istDate = stamp => stamp.toLocaleDateString("sv-SE", { timeZone: "Asia/Kolkata" });
export const sprintDigits = number => String(number).padStart(3, "0");

export function sprintCoverage(sprints) {
  const first = sprints[0]?.number;
  if (sprints.length > 1 && sprints.every((s, i) => s.number === first + i)) {
    return sprintDigits(first) + " – " + sprintDigits(sprints.at(-1).number);
  }
  return sprints.map(s => sprintDigits(s.number)).join(", ");
}

export function sprintLabel({ number, nickname, name }) {
  const base = number == null ? name : `Sprint ${sprintDigits(number)}`;
  return nickname?.trim() ? `${base} - ${nickname.trim()}` : base;
}

export function renumberSprints(sprints, index, number) {
  if (sprints[index]?.locked) return sprints;
  const used = new Set();
  const reserve = n => {
    if (!Number.isInteger(n) || n < 1 || n > 999) {
      throw new Error("Sprint numbers must fit between 001 and 999. Choose a different starting number.");
    }
    if (used.has(n)) throw new Error(`${sprintLabel({ number: n })} is already in use. Choose another number.`);
    used.add(n);
  };
  for (const s of sprints) if (s.locked) reserve(s.number);
  let next = number;
  return sprints.map((s, i) => {
    if (s.locked) return s;
    const n = index === 0 || i === index ? next : s.number;
    reserve(n);
    if (index === 0) {
      next++;
      while (used.has(next)) next++;
    }
    return n === s.number ? s : { ...s, number: n };
  });
}

/**
 * Split a date range into consecutive fixed-length sprint windows that SHARE
 * their boundary date: each sprint begins on the day the previous one ends
 * (e.g. Sprint 1 ends 2026-08-09, Sprint 2 starts 2026-08-09). The final window
 * is clamped to the range end. Returns numbered periods with ISO dates.
 */
export function generateSprintPeriods(startStr, endStr, lengthDays = 14) {
  const start = parseLocalDate(startStr);
  const end = parseLocalDate(endStr);
  if (!validPeriod(startStr, endStr) || !Number.isSafeInteger(lengthDays) || lengthDays < 1) return [];
  const periods = [];
  const cursor = new Date(start);
  let n = 1;
  while (cursor <= end) {
    const wStart = new Date(cursor);
    const wEnd = new Date(cursor);
    wEnd.setDate(wEnd.getDate() + (lengthDays - 1));
    if (wEnd >= end) {                                   // last window: clamp and stop
      wEnd.setTime(end.getTime());
      periods.push({ number: n, startDate: toISO(wStart), endDate: toISO(wEnd) });
      break;
    }
    periods.push({ number: n, startDate: toISO(wStart), endDate: toISO(wEnd) });
    if (wEnd.getTime() <= cursor.getTime()) break;       // safety: no progress (lengthDays < 2)
    cursor.setTime(wEnd.getTime());                      // next sprint starts on this end date
    n++;
  }
  return periods;
}

/**
 * Add `n` days to an ISO "YYYY-MM-DD" string (local time). Returns the input unchanged if unparseable.
 */
export function addDaysISO(str, n) {
  const d = parseLocalDate(str);
  if (!d) return str;
  d.setDate(d.getDate() + n);
  return toISO(d);
}

/**
 * The first day actually counted for a sprint. When a sprint starts on the
 * previous sprint's end date (shared boundary), that shared day is counted in
 * the EARLIER sprint only, so this sprint's window begins the next day. Used for
 * both day-counting and validating that a restricted holiday lands on a day this
 * sprint actually owns.
 */
export function effectiveCountStart(startDate, prevEndDate) {
  const shares = Boolean(startDate && prevEndDate && startDate === prevEndDate);
  return shares ? addDaysISO(startDate, 1) : startDate;
}

// Auto-suggested evaluation end: `days` after the start (default 84 = 6 fortnightly
// sprints). No −1, because with shared sprint boundaries the 6th sprint's end lands
// exactly on start + 6×14. Empty string for invalid input; editable before lock.
export function evaluationEndFrom(startStr, days = 84) {
  const s = parseLocalDate(startStr);
  if (!s) return "";
  const d = new Date(s.getFullYear(), s.getMonth(), s.getDate() + days);
  return toISO(d);
}

// Financial-quarter labels for the mandatory dropdown, e.g. "Q1 FY2026-27".
// Pure labels (no date semantics); scoring uses the evaluation start/end dates.
export function fyQuarterOptions(startFY = 2026, years = 6) {
  const out = [];
  for (let y = startFY; y < startFY + years; y++) {
    const yy = String((y + 1) % 100).padStart(2, "0");
    for (let q = 1; q <= 4; q++) out.push(`Q${q} FY${y}-${yy}`);
  }
  return out;
}

/**
 * Sanitize text for jsPDF's built-in Helvetica (WinAnsi/Latin-1). Typographic
 * glyphs like → — · × … are not encodable and corrupt the whole run, so map
 * them to ASCII and replace anything else outside Latin-1 with '?'.
 */
export function sanitizePdfText(s) {
  return String(s ?? "")
    .replace(/→/g, "->")            // →
    .replace(/[–—]/g, "-")     // – —
    .replace(/·/g, "|")             // ·
    .replace(/×/g, "x")             // ×
    .replace(/…/g, "...")           // …
    .replace(/[‘’]/g, "'")     // ‘ ’
    .replace(/[“”]/g, '"')     // “ ”
    .replace(/[^\x00-\xFF]/g, "?");      // any remaining non-Latin-1
}

/**
 * Format a date string as "Mar 31" style.
 */
export function formatDate(str) {
  if (!str) return "";
  const d = parseLocalDate(str) || new Date(str);
  return d.toLocaleDateString("en-US", { month: "short", day: "numeric" });
}

const DAY_NAMES = ["Sunday", "Monday", "Tuesday", "Wednesday", "Thursday", "Friday", "Saturday"];

/**
 * Weekday name of an ISO "YYYY-MM-DD" date ("2026-03-06" -> "Friday"), local time.
 * Included in exported holiday JSON for readability; derived (not trusted) on import.
 */
export function dayName(str) {
  const d = parseLocalDate(str);
  return d ? DAY_NAMES[d.getDay()] : "";
}
