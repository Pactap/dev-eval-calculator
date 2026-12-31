const metrics = {
  ph: ["Planned Hours", "plannedHoursBands"],
  cq: ["Code Quality", "codeQualityOptions"],
  eff: ["Efficiency", "efficiencyBands"],
  ip: ["Issue Persistence", "issuePersistBands"],
};

function basis({ developer, plan: { config, dailyCapacity }, scoringVersion }) {
  const rules = { role: developer.designation, "daily capacity": dailyCapacity, formula: scoringVersion,
    weights: Object.keys(metrics).map(key => config.weights[key]) };
  for (const [key, [label, bands]] of Object.entries(metrics)) {
    if (config.weights[key]) {
      rules[label] = key === "cq"
        ? config[bands].map(b => [b.label, b.multiplier]).sort(([a], [b]) => a.localeCompare(b))
        : config[bands].map(b => [b.min, b.max, !!b.exclusiveMax, b.multiplier]);
    }
  }
  return rules;
}

const key = plan => `${plan.quarterStart}/${plan.quarterEnd}`;

export function historyPeriods({ reports, official, decisions = [] }) {
  const byId = new Map(reports.map(r => [r.id, r]));
  const periods = new Map();
  for (const { snapshot: { plan }, withdrawn } of reports) {
    const id = key(plan);
    if (!withdrawn || !periods.has(id)) {
      periods.set(id, { id, plan, status: withdrawn ? "Withdrawn" : "No official result" });
    }
  }
  for (const { action, reportIds } of decisions) {
    if (action !== "confirm") continue;
    const source = reportIds.map(id => byId.get(id)).find(r => r?.withdrawn);
    if (source) periods.get(key(source.snapshot.plan)).status = "Withdrawn";
  }
  for (const { snapshot, reportIds, needsReview } of official) {
    const sources = reportIds.map(id => byId.get(id));
    if (!sources.length || sources.some(r => !r || r.withdrawn) || snapshot.scope !== "full") continue;
    const { plan } = snapshot;
    const id = key(plan);
    periods.set(id, { id, plan, snapshot, sources, status: needsReview ? "Needs review" : "Confirmed" });
  }
  return [...periods.values()].sort((a, b) => a.id.localeCompare(b.id));
}

const rate = (value, base) => base > 0 ? value * 100 / base : null;
const sum = (rows, key) => rows.reduce((n, row) => n + row[key], 0);

export function approvedSprints({ reports, approved }, periods) {
  const selected = new Set(periods.map(p => p.id));
  return reports.filter(r => !r.withdrawn && approved.includes(r.id) &&
    r.snapshot.scope === "sprint" && selected.has(key(r.snapshot.plan)))
    .map(({ id, snapshot, version }) => ({ id, version, sprint: snapshot.sprints[0],
      attainment: rate(snapshot.summary.ta, snapshot.summary.tb) }))
    .sort((a, b) => a.sprint.startDate.localeCompare(b.sprint.startDate));
}

function totals(snapshots) {
  const summaries = snapshots.map(s => s.summary);
  const earned = sum(summaries, "ta"), allocated = sum(summaries, "tb");
  const results = snapshots.flatMap(s => s.sprintResults).filter(r => r.bp > 0);
  // Points are already prorated. Whole-sprint volumes cannot be split across periods.
  const whole = snapshots.flatMap(({ plan, sprints, sprintResults }) =>
    sprintResults.filter((r, i) => r.bp > 0 && !r.leaks &&
      sprints[i].startDate >= plan.quarterStart && sprints[i].endDate <= plan.quarterEnd));
  const used = sum(whole, "comp") + sum(whole, "collab"), capacity = sum(whole, "ah");
  const assigned = sum(whole, "assigned"), closed = sum(whole, "closed"), reopened = sum(whole, "reop");
  const grades = new Map();
  for (const { cqO, noActivity } of whole) {
    if (!noActivity) grades.set(cqO.label, (grades.get(cqO.label) || 0) + 1);
  }
  const contributions = Object.entries(metrics).map(([key, [label]]) => ({
    label, earned: sum(results, key + "Ach"), allocated: sum(results, key + "A"),
  }));
  return { earned, allocated, attainment: rate(earned, allocated), contributions, grades,
    used, capacity, assigned, closed, reopened, excluded: results.length - whole.length,
    utilization: rate(used, capacity), closure: rate(closed, assigned), reopen: rate(reopened, closed) };
}

export function comparePeriods(periods) {
  const snapshots = periods.map(p => p.snapshot)
    .filter(s => s?.scope === "full" && s.summary.tb > 0 && Number.isFinite(s.summary.ta));
  const count = snapshots.length;
  const [first, ...rest] = snapshots.map(basis);
  const differences = count ? Object.keys(first).filter(key =>
    rest.some(other => JSON.stringify(first[key]) !== JSON.stringify(other[key]))) : [];
  const combined = count && !differences.length ? totals(snapshots) : null;
  const score = ({ summary }) => rate(summary.ta, summary.tb);
  const change = combined && count > 1 ? score(snapshots.at(-1)) - score(snapshots.at(-2)) : null;
  return { count, combined, change, differences };
}
