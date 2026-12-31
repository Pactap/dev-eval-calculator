// Chart.js config builders shared by the on-screen Analytics dashboard and the PDF
// report, so both render identically. Each builder takes (results, dark) and returns a
// plain Chart.js config object — no React, no DOM. `results` are already filtered/valid.
import {
  trendSeries, parameterTrendSeries, contributionTotals,
  strengthAverages, utilizationSeries, throughputSeries,
  validResults, hasAchieved, hasActivity, hasHours, hasTickets,
} from "./analytics.js";
import { sprintDigits, sprintLabel } from "./utils.js";

const font = size => ({ size, family: "Geist, system-ui, sans-serif" });

export const PARAM = {
  ph: { label: "Planned Hours", l: "#246d4d", d: "#60a5fa" },
  cq: { label: "Code Quality", l: "#7c3aed", d: "#a78bfa" },
  eff: { label: "Efficiency", l: "#2563a6", d: "#2dd4bf" },
  ip: { label: "Issue persistence", l: "#d97706", d: "#fbbf24" },
};
export const col = (k, dark) => (dark ? PARAM[k].d : PARAM[k].l);

function themeColors(dark) {
  return {
    tick: dark ? "#cbd5e1" : "#354f42",
    grid: dark ? "rgba(148,163,184,0.12)" : "rgba(24,45,36,0.10)",
    base: dark ? "#94a3b8" : "#57655d",
    tip: dark ? "#111827" : "#182d24",
    angle: dark ? "rgba(148,163,184,0.18)" : "rgba(24,45,36,0.14)",
  };
}

// Shared base options. `animate` is off for the PDF (synchronous capture); `scale`
// multiplies font sizes so charts stay readable when rendered large for the PDF.
function baseOpts(dark, { legend = true, animate = true, scale = 1 } = {}) {
  const c = themeColors(dark);
  const fs = (n) => Math.round(n * scale);
  return {
    responsive: true,
    maintainAspectRatio: false,
    animation: animate ? undefined : false,
    interaction: { mode: "index", intersect: false },
    plugins: {
      legend: { display: legend, position: "bottom", labels: { color: c.tick, font: font(fs(11)), boxWidth: fs(9), boxHeight: fs(9), usePointStyle: true, padding: fs(11) } },
      tooltip: {
        backgroundColor: c.tip, titleColor: "#fff",
        bodyColor: dark ? "#d1d5db" : "#e2e8f0", padding: 10,
        borderColor: dark ? "rgba(148,163,184,0.24)" : "rgba(255,255,255,0.16)", borderWidth: 1,
      },
    },
    scales: {
      x: { ticks: { color: c.tick, font: font(fs(10)), maxRotation: 0, autoSkipPadding: fs(6) }, grid: { display: false }, border: { color: c.grid } },
      y: { beginAtZero: true, ticks: { maxTicksLimit: 6, color: c.tick, font: font(fs(10)) }, grid: { color: c.grid }, border: { display: false } },
    },
  };
}
const yTitle = (opts, text, dark, scale = 1) => {
  opts.scales.y.title = { display: true, text, color: themeColors(dark).tick, font: font(Math.round(10 * scale)) };
  return opts;
};

const scoredKeys = results => Object.keys(PARAM).filter(k => results.some(r => Math.abs(r[`${k}Ach`]) >= 0.005));

export function compositionConfig(results, dark, opts = {}) {
  const keys = scoredKeys(results);
  const bars = keys.map(k => ({
    label: PARAM[k].label,
    data: results.map(r => Number((r[`${k}Ach`] ?? 0).toFixed(2))),
    backgroundColor: col(k, dark), borderRadius: 4, borderSkipped: false, stack: "score", maxBarThickness: 46, order: 2,
  }));
  const base = {
    label: "Base (target)", type: "line",
    data: results.map(r => Number((r.bp ?? 0).toFixed(2))),
    borderColor: themeColors(dark).base, backgroundColor: themeColors(dark).base,
    borderWidth: 2, borderDash: [5, 4], pointRadius: 2, pointHoverRadius: 4, tension: 0, stack: "target", order: 0,
  };
  const o = baseOpts(dark, opts);
  o.scales.x.stacked = true; o.scales.y.stacked = true;
  return { type: "bar", data: { labels: results.map((r, i) => r.name || `Sprint ${i + 1}`), datasets: [...bars, base] }, options: yTitle(o, "Achieved points", dark, opts.scale) };
}

function draftSegments(results) {
  return { borderDash: ({ p0DataIndex, p1DataIndex }) =>
    results[p0DataIndex].open || results[p1DataIndex].open ? [5, 4] : undefined };
}

export function trendConfig(results, dark, opts = {}) {
  const s = trendSeries(results);
  return {
    type: "line",
    data: { labels: s.map(x => x.name), datasets: [
      { label: "Achieved", data: s.map(x => x.achieved), borderColor: col("eff", dark), backgroundColor: col("eff", dark), segment: draftSegments(results), pointRadius: 3, borderWidth: 2 },
      { label: "Base (target)", data: s.map(x => x.base), borderColor: themeColors(dark).base, backgroundColor: themeColors(dark).base, borderDash: [5, 4], tension: 0, pointRadius: 2, borderWidth: 2 },
    ] },
    options: yTitle(baseOpts(dark, opts), "Points", dark, opts.scale),
  };
}

export function parameterTrendConfig(results, dark, opts = {}) {
  const s = parameterTrendSeries(results);
  const line = (label, k) => ({ label, data: s.map(x => x[k]), borderColor: col(k, dark), backgroundColor: col(k, dark), segment: draftSegments(results), pointRadius: 3, borderWidth: 2 });
  const options = baseOpts(dark, opts);
  options.scales.y.ticks.callback = value => `${value}%`;
  return {
    type: "line",
    data: { labels: s.map(x => x.name), datasets: [line("Planned Hours %", "ph"), line("Efficiency %", "eff"), line("Issue Persistence %", "ip")] },
    options,
  };
}

export function strengthsConfig(results, dark, opts = {}) {
  const a = strengthAverages(results);
  const c = themeColors(dark);
  const accent = col("cq", dark);
  const s = opts.scale || 1;
  return {
    type: "radar",
    data: { labels: [PARAM.ph.label, PARAM.cq.label, PARAM.eff.label, ["Issue", "persistence"]], datasets: [{
      label: "Avg multiplier", data: [a.ph, a.cq, a.eff, a.ip],
      borderColor: accent, backgroundColor: dark ? "rgba(167,139,250,0.22)" : "rgba(124,58,237,0.16)",
      pointBackgroundColor: accent, borderWidth: 2,
    }] },
    options: {
      responsive: true, maintainAspectRatio: false, animation: opts.animate === false ? false : undefined,
      plugins: { legend: { display: false }, tooltip: { backgroundColor: c.tip, titleColor: "#fff", bodyColor: dark ? "#d1d5db" : "#e2e8f0", padding: 10 } },
      scales: { r: { suggestedMin: 0, angleLines: { color: c.angle }, grid: { color: c.angle }, pointLabels: { color: c.tick, font: font(Math.round(10 * s)) }, ticks: { maxTicksLimit: 5, color: c.tick, backdropColor: "transparent", font: font(Math.round(9 * s)) } } },
    },
  };
}

export function contributionConfig(results, dark, opts = {}) {
  const t = contributionTotals(results);
  const c = themeColors(dark);
  const keys = Object.keys(t).filter(k => t[k] !== 0);
  if (!keys.length) return null;
  const labels = keys.map(k => PARAM[k].label);
  const data = keys.map(k => t[k]);
  const backgroundColor = keys.map(k => col(k, dark));
  // Doughnut arcs use absolute values, which would turn a deduction into a gain.
  if (data.some(value => value < 0)) {
    const options = yTitle(baseOpts(dark, { ...opts, legend: false }), "Points", dark, opts.scale);
    options.indexAxis = "y";
    options.interaction.axis = "y";
    [options.scales.x, options.scales.y] = [options.scales.y, options.scales.x];
    return { type: "bar", data: { labels, datasets: [{ label: "Points", data, backgroundColor, borderRadius: 4, maxBarThickness: 38 }] }, options };
  }
  return {
    type: "doughnut",
    data: { labels, datasets: [{
      data, backgroundColor,
      borderColor: dark ? "#182d24" : "#ffffff", borderWidth: 2,
    }] },
    options: {
      responsive: true, maintainAspectRatio: false, cutout: "58%", animation: opts.animate === false ? false : undefined,
      plugins: {
        legend: { position: "bottom", labels: { color: c.tick, font: font(Math.round(11 * (opts.scale || 1))), boxWidth: Math.round(12 * (opts.scale || 1)), usePointStyle: true, padding: 12 } },
        tooltip: { backgroundColor: c.tip, titleColor: "#fff", bodyColor: dark ? "#d1d5db" : "#e2e8f0", padding: 10, callbacks: { label: ctx => `${ctx.label}: ${Number(ctx.raw).toFixed(2)} pts` } },
      },
    },
  };
}

export function utilizationConfig(results, dark, opts = {}) {
  const s = utilizationSeries(results);
  return {
    type: "bar",
    data: { labels: s.map(x => x.name), datasets: [
      { label: "Used hours", data: s.map(x => x.used), backgroundColor: col("ph", dark), borderRadius: 4, maxBarThickness: 26 },
      { label: "Allotted", data: s.map(x => x.allotted), backgroundColor: dark ? "rgba(148,163,184,0.35)" : "rgba(100,116,139,0.30)", borderRadius: 4, maxBarThickness: 26 },
    ] },
    options: yTitle(baseOpts(dark, opts), "Hours", dark, opts.scale),
  };
}

export function throughputConfig(results, dark, opts = {}) {
  const s = throughputSeries(results);
  const bar = (label, key, color) => ({ label, data: s.map(x => x[key]), backgroundColor: color, borderRadius: 3, maxBarThickness: 18 });
  return {
    type: "bar",
    data: { labels: s.map(x => x.name), datasets: [
      bar("Assigned", "assigned", dark ? "#64748b" : "#94a3b8"),
      bar("Marked closed", "closed", col("eff", dark)),
      bar("Reopened", "reopened", col("ip", dark)),
    ] },
    options: baseOpts(dark, opts),
  };
}

export function reportCharts(sprintResults, sprints, dark, opts) {
  const results = validResults(sprintResults.map((result, i) => {
    const sprint = sprints[i];
    const number = sprint.number ?? i + 1;
    const name = sprints.length > 12 ? sprintDigits(number) : sprintLabel({ number });
    const open = !sprint.locked;
    return { ...result, open, name: open ? [name, "Open"] : name };
  }));
  const scored = hasAchieved(results) || scoredKeys(results).length > 0;
  const chart = (title, show, build, empty) => ({ title, config: show ? build(results, dark, opts) : null, empty });
  return [
    chart("Score composition", scored, compositionConfig, "No points recorded by metric yet."),
    chart("Achieved vs target", scored, trendConfig, "No achieved points to compare with the base yet."),
    chart("Strengths", scored, strengthsConfig, "No scored activity to compare across metrics."),
    chart("Score contribution", scored, contributionConfig, "No net contributions by metric."),
    chart("Parameter trends", hasActivity(results), parameterTrendConfig, "Enter hours or tickets to see percentage trends."),
    chart("Hours utilization", hasHours(results), utilizationConfig, "No completed or collaboration hours recorded."),
    chart("Ticket throughput", hasTickets(results), throughputConfig, "No tickets recorded."),
  ];
}
