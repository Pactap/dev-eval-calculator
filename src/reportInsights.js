import { hasActivity, strengthAverages, validResults } from "./analytics.js";
import { sprintLabel } from "./utils.js";

const labels = { ph: "Planned hours", cq: "Code quality", eff: "Efficiency", ip: "Issue persistence" };
const sum = (rows, field) => rows.reduce((total, r) => total + (r[field] ?? 0), 0);
const positive = n => Number.isFinite(n) && n > 0;
const points = n => n.toFixed(2);
const pct = n => `${Number(n.toFixed(1))}%`;
const sprintName = (s, index) => sprintLabel({ number: s.number ?? index + 1 });

function completedInsights(completed, quarterBase, totalWorkingDays, warnings) {
  const chronological = [...completed].sort((a, b) => (a.endDate || "").localeCompare(b.endDate || ""));
  const results = chronological.map(s => s.lockedResult);
  const valid = results.every(r => positive(r?.bp) && Number.isFinite(100 * r.total / r.bp)
    && Number.isFinite(r.total) && !r.missingGrade && !r.leaks);
  const target = positive(quarterBase) && positive(totalWorkingDays);
  if (!valid) warnings.push("Check the frozen scores and bases of completed sprints.");
  if (!target) warnings.push("Set a positive evaluation base and working days.");

  const scores = valid ? results.map(r => 100 * r.total / r.bp) : [];
  let growth = "Two completed sprints are needed to compare scores.";
  let consistency = "Two completed sprints are needed to measure consistency.";
  if (scores.length >= 2) {
    const change = Number((scores.at(-1) - scores.at(-2)).toFixed(1));
    const [previous, current] = chronological.map(sprintName).slice(-2);
    growth = change
      ? `${previous} earned ${pct(scores.at(-2))} of base. ${current} earned ${pct(scores.at(-1))}, ${change > 0 ? "up" : "down"} ${Math.abs(change)} percentage points.`
      : `From ${previous} to ${current}, the score was unchanged at ${pct(scores.at(-1))} of base.`;
    const low = pct(Math.min(...scores)), high = pct(Math.max(...scores));
    consistency = low === high ? `All completed sprints earned ${low} of base.`
      : `Completed scores ranged from ${low} to ${high} of base.`;
  }

  const earned = valid ? sum(results, "total") : 0;
  const needed = quarterBase - earned;
  const recovery = !target || !valid ? "Check the evaluation target and completed scores."
    : needed < 0.005 ? "Completed sprints have met the evaluation target."
    : `Completed sprints earned ${points(earned)} points. Another ${points(needed)} would meet the evaluation target.`;
  const changedRate = target && valid && results.some(r =>
    Math.abs(r.bp - quarterBase / totalWorkingDays * r.wd) > 0.000001);
  if (changedRate) warnings.push("Some locked sprints use a different daily rate. Review their allocations before forecasting.");
  const estimate = target && valid && !changedRate && hasActivity(results) ? earned / sum(results, "bp") * quarterBase : null;
  const forecast = Number.isFinite(estimate)
    ? `Estimated evaluation score is ${points(estimate)} points based on completed sprints.`
    : changedRate ? "Estimate unavailable because the daily rate has changed."
    : "Estimate unavailable until completed sprints have valid scores and activity.";
  return { growth, consistency, recovery, forecast };
}

function chartCaptions(rows, metrics) {
  if (!hasActivity(rows)) return Array(7).fill("No activity recorded for the included sprints.");
  const highest = rows.reduce((a, b) => a.total > b.total ? a : b);
  const main = metrics.slice().sort((a, b) => highest[b.key + "Ach"] - highest[a.key + "Ach"])[0];
  const averages = strengthAverages(rows);
  const strongest = metrics.slice().sort((a, b) => averages[b.key] - averages[a.key])[0];
  const largest = metrics.slice().sort((a, b) => b.earned - a.earned)[0];
  const negative = metrics.find(m => m.earned < 0);
  const last = rows.filter(r => r.assigned > 0).at(-1);
  const closureRate = last ? `${last.name} recorded a ticket closure rate of ${pct(last.effPct)}.`
    : "No assigned tickets to calculate a closure rate.";
  const used = sum(rows, "comp") + sum(rows, "collab");
  const hours = sum(rows, "ah");
  const targetRows = rows.filter(r => positive(r.bp));
  const assigned = sum(rows, "assigned");
  const closed = sum(rows, "closed");
  const reopened = sum(rows, "reop");
  return [
    main ? `${main.label} contributed ${points(highest[main.key + "Ach"])} points in ${highest.name}, which earned ${points(highest.total)} overall.`
      : "No points recorded by metric.",
    targetRows.length ? `${targetRows.filter(r => r.total >= r.bp).length} of ${targetRows.length} sprint targets met or exceeded.`
      : "No positive sprint bases to compare.",
    strongest ? `${strongest.label} averaged a ${points(averages[strongest.key])}x multiplier across sprints.`
      : "No weighted metrics to compare.",
    negative ? `${negative.label} contributed ${points(negative.earned)} points to the total.`
      : largest ? `${largest.label} contributed ${points(largest.earned)} of ${points(sum(rows, "total"))} points.`
      : "No points allocated to these metrics.",
    rows.some(r => r.zeroClosed || r.closed === 0)
      ? `${closureRate} No closed tickets means a gap in Issue Persistence. The worst band still applies.`
      : closureRate,
    hours ? `${+used.toFixed(1)} of ${+hours.toFixed(1)} available hours were used (${pct(100 * used / hours)}).`
      : "No available hours recorded.",
    `${closed} marked closed, ${assigned} assigned and ${reopened} reopened.`,
  ];
}

function reviewSprint(row) {
  if (!row) return "Set sprint dates and record hours and ticket counts to review the score.";
  if (row.noActivity) return `${row.name} has no activity. Check the hours and ticket counts.`;
  if (!row.assigned) return `${row.name} has no assigned tickets. Confirm the assignment count before reviewing efficiency.`;
  const next = row.closed < row.assigned ? "Check outstanding ticket statuses and logged hours."
    : row.reop ? "Review the reasons for reopened tickets." : "Confirm ticket statuses and logged hours.";
  return `${row.name} recorded ${row.closed} ticket closures and ${row.assigned} assignments. ${next}`;
}

export function reportInsights({ sprints, sprintResults, completed, quarterBase, totalWorkingDays }) {
  const rows = validResults(sprintResults.map((r, i) => ({
    ...r, name: sprintName(sprints[i], i), open: !sprints[i].locked,
  }))).filter(r => Number.isFinite(r.total) && Number.isFinite(r.bp));
  const warnings = [];
  if (!rows.length || rows.length < sprints.length) warnings.push("Check sprint dates, productive days and scores.");
  if (sprints.some(s => !s.locked)) warnings.push("Open sprints can still change the score.");
  if (rows.some(r => r.leaks)) warnings.push("Partial sprints use only the base for days in the evaluation period.");
  if (rows.some(r => r.missingGrade)) warnings.push("Select a code quality grade for each sprint.");
  if (rows.some(r => r.noActivity)) warnings.push("Some sprints have no activity recorded.");
  if (rows.some(r => !r.noActivity && !r.assigned)) warnings.push("Check sprints with no assigned tickets.");
  if (rows.some(r => !r.noActivity && !r.comp && !r.collab)) warnings.push("Check sprints with no hours recorded.");

  const metrics = Object.entries(labels).map(([key, label]) => ({
    key, label, allocated: sum(rows, key + "A"), earned: sum(rows, key + "Ach"),
  })).filter(m => m.allocated || m.earned);
  const drivers = metrics.map(({ label, earned, allocated }) => ({
    label, delta: Number(points(earned - allocated)),
  }));
  const gains = drivers.filter(d => d.delta > 0).sort((a, b) => b.delta - a.delta);
  const losses = drivers.filter(d => d.delta < 0).sort((a, b) => a.delta - b.delta);
  const explanation = [
    gains.length && `${gains[0].label} earned ${points(gains[0].delta)} points above its allocation.`,
    losses.length && `${losses[0].label} fell ${points(-losses[0].delta)} points short of its allocation.`,
  ].filter(Boolean).join(" ") || (metrics.length ? "Each metric matched its allocation." : "No base points allocated.");

  const outlook = completedInsights(completed, quarterBase, totalWorkingDays, warnings);
  const open = rows.filter(r => r.open);
  const locked = rows.filter(r => !r.open);
  const score = group => `${points(sum(group, "total"))} points against a base of ${points(sum(group, "bp"))}`;
  const comparison = open.length && locked.length
    ? `Locked sprints earned ${score(locked)}. Open sprints currently add ${score(open)}.`
    : outlook.growth;
  return {
    drivers, explanation, warnings, ...outlook, comparison,
    review: reviewSprint(open.find(r => !r.noActivity) ?? open[0] ?? rows.at(-1)),
    captions: chartCaptions(rows, metrics),
  };
}
