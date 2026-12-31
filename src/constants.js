export const DEFAULT_CONFIG = {
  bandsVersion: 2,              // band edge rule + label style; older saved configs are upgraded once on load (upgradeBands)
  weights: { ph: 0.40, cq: 0.20, eff: 0.40, ip: 0.00 },
  holidays: [],                 // company holidays: array of "YYYY-MM-DD" (scoring source of truth)
  holidayNames: {},             // optional { "YYYY-MM-DD": "Diwali" } labels for company holidays
  restrictedHolidayPool: [],    // admin-declared optional holidays: [{ date: "YYYY-MM-DD", label: "Holi" }] — a developer may avail one per calendar year
  plannedHoursBands: [
    { label: "91-100", min: 90, max: 100.01, multiplier: 1.75 },
    { label: "81-90", min: 80, max: 90, multiplier: 1.50 },
    { label: "71-80", min: 70, max: 80, multiplier: 1.20 },
    { label: "61-70", min: 60, max: 70, multiplier: 1.00 },
    { label: "51-60", min: 50, max: 60, multiplier: 0.75 },
    { label: "41-50", min: 40, max: 50, multiplier: 0.50 },
    { label: "30-40", min: 30, max: 40, multiplier: 0.30 },
    { label: "Below 30", min: 0, max: 30, multiplier: 0.00, exclusiveMax: true },
  ],
  codeQualityOptions: [
    { label: "Outstanding", multiplier: 1.50 },
    { label: "Good", multiplier: 1.30 },
    { label: "Satisfactory", multiplier: 1.00 },
    { label: "Needs Improvement", multiplier: 0.60 },
    { label: "Unsatisfactory", multiplier: 0.30 },
    { label: "Poor", multiplier: -0.30 },
  ],
  efficiencyBands: [
    { label: "100%+", min: 100, max: Infinity, multiplier: 1.30 },
    { label: "91-100%", min: 90, max: 100, multiplier: 1.10 },
    { label: "81-90%", min: 80, max: 90, multiplier: 0.80 },
    { label: "70-80%", min: 70, max: 80, multiplier: 0.40 },
    { label: "Below 70%", min: 0, max: 70, multiplier: 0.20, exclusiveMax: true },
  ],
  issuePersistBands: [
    { label: "0-10%", min: 0, max: 10, multiplier: 1.50 },
    { label: "11-20%", min: 10, max: 20, multiplier: 1.00 },
    { label: "21-30%", min: 20, max: 30, multiplier: 0.70 },
    { label: "31-40%", min: 30, max: 40, multiplier: 0.30 },
    { label: "40%+", min: 40, max: Infinity, multiplier: -0.50 },
  ],
};

// Only migrate shipped labels paired with their original bounds. Keep custom multipliers.
const LEGACY_BANDS = {
  plannedHoursBands: [
    ["90-100", 90, 100.01, "91-100"], ["80-90", 80, 90, "81-90"],
    ["70-80", 70, 80, "71-80"], ["60-70", 60, 70, "61-70"],
    ["50-60", 50, 60, "51-60"], ["40-50", 40, 50, "41-50"],
    ["Below 30", 0, 30, "Below 30"],
  ],
  efficiencyBands: [
    ["91-100%", 91, 100, "91-100%"], ["81-90%", 81, 91, "81-90%"],
    ["71-80%", 71, 81, "70-80%"], ["70% and Below", 0, 71, "Below 70%"],
  ],
  issuePersistBands: [
    ["10-20%", 10, 20, "11-20%"], ["20-30%", 20, 30, "21-30%"], ["30-40%", 30, 40, "31-40%"],
  ],
};

export function upgradeBands(key, bands) {
  const upgraded = bands.map(b => {
    const legacy = LEGACY_BANDS[key].find(([label, min, max]) =>
      b.label === label && b.min === min && b.max === max);
    if (!legacy || b.exclusiveMax !== undefined) return b;
    const current = DEFAULT_CONFIG[key].find(row => row.label === legacy[3]);
    return { ...b, ...current, multiplier: b.multiplier };
  });
  // A moved threshold must still meet every neighbour that shared it.
  if (key === "efficiencyBands") {
    const upper = new Map();
    for (const [i, b] of bands.entries()) {
      const prev = upper.get(b.max);
      upper.set(b.max, prev === undefined || prev === upgraded[i].max ? upgraded[i].max : null);
    }
    if (bands.some((b, i) => upper.has(b.min) && upper.get(b.min) !== upgraded[i].min)) return bands;
  }
  return upgraded;
}

let _sprintId = 0;
export function createSprint(overrides = {}) {
  return {
    id: ++_sprintId,
    number: 1,
    nickname: "",
    workingDays: "",
    completedHours: "",
    collaborationHours: "",
    codeQuality: "Satisfactory",
    assignedTickets: "",
    closedTickets: "",
    reopenedTickets: "",
    restrictedHoliday: "",     // ISO date of a developer's restricted (optional) holiday in this sprint, if any
    restrictedHolidayKey: "",  // devKey the restricted holiday was recorded under, so it releases correctly even if the Employee ID is later edited
    locked: false,
    lockedResult: null,
    draft: false,
    startDate: "",
    endDate: "",
    ...overrides,
  };
}
