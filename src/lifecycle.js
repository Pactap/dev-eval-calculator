import { createSprint } from "./constants.js";
import { configProblem, reviveConfig } from "./configValidation.js";
import { computeSprintResult, computeQuarterlySummary, isPositiveNumber } from "./scoring.js";
import { devKeyOf } from "./restrictedHolidays.js";
import { countWorkingDays, effectiveCountStart, validPeriod, istDate, parseLocalDate, sprintLabel, toISO } from "./utils.js";

export function isEmployed(developer, date) {
  return !developer || developer.intervals.some(({ start, end }) => date >= start && (!end || date <= end));
}

export function eligibleDays(start, end, holidays, developer) {
  if (!validPeriod(start, end)) return [];
  const excluded = new Set(holidays);
  const last = parseLocalDate(end);
  const days = [];
  for (let d = parseLocalDate(start); d <= last; d.setDate(d.getDate() + 1)) {
    if (d.getDay() === 0 || d.getDay() === 6) continue;
    const date = toISO(d);
    if (!excluded.has(date) && isEmployed(developer, date)) days.push(date);
  }
  return days;
}

export function reportDays(start, end, holidays, developer, included) {
  const leave = included.map(s => s.restrictedHoliday).filter(Boolean);
  return eligibleDays(start, end, holidays.concat(leave), developer);
}

// Labels can change on a new document without revising the underlying work.
export function samePlan(a, b) {
  const basis = ({ quarterLabel, slots, ...plan }) => ({
    ...plan, slots: slots.map(({ number, ...slot }) => slot),
  });
  return same(basis(a), basis(b));
}

export function scoringBasis({ quarterStart, quarterEnd, quarterBase, dailyCapacity, config, developer }) {
  return JSON.stringify([quarterStart, quarterEnd, quarterBase, dailyCapacity, config, developer?.intervals]);
}

const same = (a, b) => JSON.stringify(a) === JSON.stringify(b);
export const slotKey = s => `${s.startDate}/${s.endDate}`;
const byStart = (a, b) => a.startDate.localeCompare(b.startDate) || a.endDate.localeCompare(b.endDate);

function validRange(start, end) {
  return validPeriod(start, end, 367);
}

function sprintCalendar(holidays, restrictedHoliday) {
  return restrictedHoliday ? [...holidays, restrictedHoliday] : holidays;
}

function checkRange(start, end) {
  if (!validRange(start, end)) {
    throw new Error("Use valid, ordered dates spanning at most one year.");
  }
}

function note(value = "") {
  if (typeof value !== "string" || value.length > 600) throw new Error("Invalid report text.");
  return value;
}

export function normalizeFeedback(feedback = {}) {
  const clean = text => note(text).trim().replace(/\r\n?/g, "\n").replace(/\n{3,}/g, "\n\n");
  return { observations: clean(feedback.observations), goals: clean(feedback.goals) };
}

export function observations(s, normalize = false) {
  const raw = {};
  for (const key of ["completedHours", "collaborationHours", "assignedTickets", "closedTickets", "reopenedTickets"]) {
    const value = s[key] === undefined ? "" : s[key];
    if (value !== "" && !((typeof value === "number" ||
        (typeof value === "string" && /^(?:\d+|\d*\.\d+)(?:e[+-]?\d+)?$/i.test(value))) &&
        Number.isFinite(Number(value)) && Number(value) >= 0 &&
        (key.endsWith("Hours") || Number.isSafeInteger(Number(value))))) {
      throw new Error(`Invalid ${key.replace(/[A-Z]/g, c => " " + c.toLowerCase())}. Enter non-negative hours and whole ticket counts.`);
    }
    raw[key] = normalize && value !== "" ? String(Number(value)) : value;
  }
  return raw;
}

export function makeSnapshot({ developer, quarterStart, quarterEnd, quarterLabel, quarterBase,
  dailyCapacity, config, sprints, included = sprints, scope, feedback = {} }) {
  if (!developer?.id || !developer.intervals?.length) throw new Error("Choose a developer.");
  if (!validPeriod(quarterStart, quarterEnd)) throw new Error("Use ordered evaluation dates spanning at most 1,096 days.");
  if (!note(quarterLabel).trim()) throw new Error("Choose a financial quarter.");
  if (!isPositiveNumber(quarterBase) || !isPositiveNumber(dailyCapacity)) throw new Error("Check base and capacity.");
  if (!Array.isArray(sprints) || !sprints.length || sprints.length > 999 ||
      !Array.isArray(included) || !included.length || included.length > sprints.length ||
      !["sprint", "progress", "full"].includes(scope) || (scope === "sprint" && included.length !== 1)) {
    throw new Error("Invalid sprint plan or report scope.");
  }
  config = reviveConfig(config);
  const issue = configProblem(config);
  if (issue) throw new Error(issue);
  const { id, revision, firstName, lastName, empId, designation, doj } = developer;
  const intervals = developer.intervals.map(({ start, end }) => ({ start, end }));
  const profile = { id, revision, firstName, lastName, empId, designation, doj };
  const totalWorkingDays = countWorkingDays(quarterStart, quarterEnd, config.holidays);
  if (!totalWorkingDays) throw new Error("No company working days in this period.");
  const dailyRate = quarterBase / totalWorkingDays;
  // Preserve the original snapshot format for periods supported before multi-year reports.
  const legacyCalendar = validRange(quarterStart, quarterEnd);
  const basis = scoringBasis({ quarterStart, quarterEnd, quarterBase, dailyCapacity, config, developer });
  const selected = new Map(included.map(s => [slotKey(s), s]));
  const numbers = new Set();
  const claimed = new Set();
  const used = new Set();
  const issued = new Set();
  const rows = [], sprintResults = [];
  const planned = sprints.filter(s => {
    if (scope !== "full" && !s.locked && !selected.has(slotKey(s))) return validRange(s.startDate, s.endDate);
    checkRange(s.startDate, s.endDate);
    return true;
  });
  // Ownership follows the entire plan, even when only the last sprint is issued.
  const slots = planned.sort(byStart).map((s, index, all) => {
    const { number, startDate, endDate } = s;
    if (!Number.isInteger(number) || number < 1 || number > 999 || numbers.has(number)) {
      throw new Error("Use unique sprint numbers from 001 to 999.");
    }
    numbers.add(number);
    const countStart = effectiveCountStart(startDate, all[index - 1]?.endDate);
    const dates = eligibleDays(countStart, endDate, config.holidays, developer);
    const exclusionReason = dates.length || startDate < quarterStart || endDate > quarterEnd ? ""
      : "No working days within employment and the company calendar.";
    const slot = { slotKey: slotKey(s), number, startDate, endDate, sharesStartBoundary: countStart !== startDate,
      exclusionReason };
    const source = selected.get(slot.slotKey);
    for (const date of dates) {
      // Overlaps wholly outside the provisional selection cannot change its allocation.
      if ((source || scope === "full" ? used : issued).has(date)) throw new Error(`Sprint dates overlap on ${date}.`);
      used.add(date);
      if (source) issued.add(date);
    }
    if (!source && scope === "full" && !exclusionReason) throw new Error("Missing sprint coverage for a full evaluation.");
    if (!source) return slot;
    if (source.number !== number) throw new Error("Sprint does not match the plan.");
    const restrictedHoliday = source.restrictedHoliday ?? "";
    if (typeof restrictedHoliday !== "string") throw new Error("Invalid restricted holiday.");
    if (restrictedHoliday) {
      const year = restrictedHoliday.slice(0, 4);
      if (!dates.includes(restrictedHoliday) || !config.restrictedHolidayPool.some(h => h.date === restrictedHoliday) ||
          [...claimed].some(date => date.startsWith(year))) throw new Error("Check restricted holiday dates and annual quota.");
      claimed.add(restrictedHoliday);
    }
    const sprintHolidays = sprintCalendar(config.holidays, restrictedHoliday);
    const days = dates.filter(d => d !== restrictedHoliday && d >= quarterStart && d <= quarterEnd);
    const workingDays = String(dates.length - Number(Boolean(restrictedHoliday)));
    const row = { ...slot, nickname: note(source.nickname), ...observations(source),
      codeQuality: note(source.codeQuality), zeroConfirmed: source.zeroConfirmed === true,
      restrictedHoliday, days, sprintHolidays: legacyCalendar ? sprintHolidays : undefined, workingDays, workingDaysTotal: workingDays,
      workingDaysInQuarter: String(days.length), locked: source.locked === true };
    const result = computeSprintResult(row, dailyRate, dailyCapacity, config);
    if (result.missingGrade || Object.values(result).some(v => typeof v === "number" && !Number.isFinite(v))) {
      throw new Error("Invalid grade or nonfinite sprint score.");
    }
    if (row.locked) {
      if ((source.lockBasis && source.lockBasis !== basis) ||
          (source.sprintHolidays && !same(source.sprintHolidays, sprintHolidays)) ||
          (source.sharesStartBoundary != null && source.sharesStartBoundary !== slot.sharesStartBoundary) ||
          (source.lockedResult && !same({ ...source.lockedResult, name: result.name }, result))) {
        throw new Error(`The locked score or basis changed. Review and re-lock ${sprintLabel(source)}.`);
      }
      row.lockedResult = result;
    }
    rows.push(row);
    sprintResults.push(result);
    return slot;
  });
  if (rows.length !== included.length || selected.size !== included.length) throw new Error("Check duplicate or unplanned sprints.");
  const eligibleDates = reportDays(quarterStart, quarterEnd, config.holidays, developer, rows);
  const summary = computeQuarterlySummary(sprintResults, eligibleDates.length, dailyRate);
  if (!Object.values(summary).every(Number.isFinite)) throw new Error("Report totals exceed the supported range. Reduce the base or sprint values.");
  const plan = { quarterStart, quarterEnd, quarterLabel, quarterBase,
    dailyCapacity, config, intervals, slots };
  // JSON stores open-ended band maxima as null. reviveConfig restores them for scoring.
  return JSON.parse(JSON.stringify({ scoringVersion: 1, developer: profile, plan, scope, sprints: rows, sprintResults,
    feedback: { observations: note(feedback.observations), goals: note(feedback.goals) },
    summary, totalWorkingDays, dailyRate, eligibleDates }));
}

export function recheckSnapshot(snapshot, developer) {
  if (snapshot.developer.id !== developer.id || snapshot.developer.revision !== developer.revision) {
    throw new Error("The developer changed. Refresh and review before saving.");
  }
  const { plan, scope, feedback, sprints } = snapshot;
  if (sprints.some(s => s.locked && !s.lockedResult)) throw new Error("Missing locked score.");
  return makeSnapshot({ ...plan, developer, scope, feedback, sprints: plan.slots, included: sprints });
}

export function approvalError(snapshot, today = istDate(new Date())) {
  const { scope, sprints, sprintResults, plan, eligibleDates } = snapshot;
  if (scope === "progress") return "Progress reports cannot be approved.";
  if (scope === "full" && plan.quarterEnd >= today) return "The period must have ended before today in India.";
  const credited = new Set();
  for (const [index, s] of sprints.entries()) {
    const outside = s.startDate < plan.quarterStart || s.endDate > plan.quarterEnd;
    if (scope === "sprint" && outside) return "A sprint cannot fall outside the evaluation period.";
    const result = sprintResults[index];
    if (!isPositiveNumber(result.bp)) {
      if (outside || !s.exclusionReason || !result.noActivity) return "A sprint needs positive allocation or a documented exclusion.";
      continue;
    }
    if (!s.locked) return "Review and lock each sprint.";
    if (s.endDate >= today) return "The sprint must have ended before today in India.";
    if (result.noActivity && !s.zeroConfirmed) return "Confirm zero work or enter the sprint results.";
    for (const date of s.days) {
      if (credited.has(date)) return "A day cannot count twice.";
      credited.add(date);
    }
  }
  if (!credited.size) return "No positive allocation for this evaluation.";
  if (scope === "full" && eligibleDates.some(d => !credited.has(d))) return "Missing sprint coverage. Account for every eligible day.";
  return "";
}

export function assembleSnapshots(snapshots, scope = "full") {
  const first = snapshots[0];
  if (!first || snapshots.some(s => !samePlan(s.plan, first.plan) || s.developer.id !== first.developer.id)) {
    throw new Error("Choose one developer and a consistent plan and scoring basis.");
  }
  const numbers = new Map(first.plan.slots.map(s => [s.slotKey, s.number]));
  const included = snapshots.flatMap(s => s.sprints).map(s => ({ ...s, number: numbers.get(s.slotKey) }));
  if (new Set(included.map(slotKey)).size !== included.length) throw new Error("Choose each sprint only once.");
  const { plan, developer } = first;
  return makeSnapshot({ ...plan, developer: { ...developer, intervals: plan.intervals },
    sprints: plan.slots, included, scope });
}

export function resumeSprints({ plan, developer, sprints }) {
  const lockBasis = scoringBasis({ ...plan, developer: { intervals: plan.intervals } });
  return plan.slots.map(slot => {
    const row = sprints.find(s => s.slotKey === slot.slotKey);
    if (!row) return createSprint({ ...slot, draft: true });
    return createSprint({ ...row, lockBasis: row.locked ? lockBasis : null,
      sprintHolidays: row.sprintHolidays ?? sprintCalendar(plan.config.holidays, row.restrictedHoliday),
      restrictedHolidayKey: row.restrictedHoliday ? devKeyOf(developer) : "" });
  });
}
