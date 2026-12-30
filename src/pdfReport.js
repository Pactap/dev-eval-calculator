import { jsPDF } from "jspdf";
import autoTable from "jspdf-autotable";
import {
  Chart as ChartJS,
  BarController, LineController, DoughnutController, RadarController,
  CategoryScale, LinearScale, RadialLinearScale,
  BarElement, LineElement, PointElement, ArcElement, Filler, Tooltip, Legend,
} from "chart.js";
import { sanitizePdfText as A, countWeekends, isWeekend, addDaysISO, istDate, sprintDigits } from "./utils.js";
import { sprintCompanyHolidays, summarizeAvailability } from "./availability.js";
import { reportCharts } from "./analyticsCharts.js";
import { APP_VERSION } from "./version.js";

ChartJS.register(
  BarController, LineController, DoughnutController, RadarController,
  CategoryScale, LinearScale, RadialLinearScale,
  BarElement, LineElement, PointElement, ArcElement, Filler, Tooltip, Legend,
);

/* ---- Palette (Fortune-500 restrained navy/slate) ---- */
const NAVY = [30, 58, 138];
const ACCENT = [29, 78, 216];
const INK = [17, 38, 68];
const MUTED = [74, 97, 134];
const RULE = [226, 232, 240];
const ALT = [246, 249, 252];
const POS = [4, 120, 87];
const NEG = [180, 35, 24];
const WHITE = [255, 255, 255];

const MARGIN = { top: 101, bottom: 60, left: 36, right: 36 };

/* ---- Formatting helpers ---- */
export function reportFileName(sprints, devName, stamp, provisional = false) {
  const name = devName ? A(devName).replace(/[^A-Za-z0-9]+/g, "-").slice(0, 100).replace(/^-+|-+$/g, "") : "";
  const first = sprintDigits(sprints[0].number);
  const last = sprintDigits(sprints.at(-1).number);
  const range = sprints.length === 1 ? `Sprint-${first}` : `Sprints-${first}-${last}`;
  return ["Dev-Eval-Report", provisional && "Provisional", name, range, istDate(stamp)].filter(Boolean).join("-") + ".pdf";
}

function fmtDate(str) {
  if (!str) return "-";
  const [y, m, d] = String(str).split("-").map(Number);
  if (!y || !m || !d) return "-";
  const months = ["Jan", "Feb", "Mar", "Apr", "May", "Jun", "Jul", "Aug", "Sep", "Oct", "Nov", "Dec"];
  return `${String(d).padStart(2, "0")} ${months[m - 1]} ${y}`;
}
const n2 = (v) => (Number.isFinite(v) ? v.toFixed(2) : "-");
const n4 = (v) => (Number.isFinite(v) ? v.toFixed(4) : "-");
const pct = (v) => (Number.isFinite(v) ? `${v.toFixed(1)}%` : "-");
const mult = (v) => (Number.isFinite(v) ? `${v.toFixed(2)}x` : "-");
const dash = (v) => (v == null || v === "" ? "-" : A(v));

/**
 * Return the exact bytes to register and download. Never render the document twice.
 * Throws on failure so the caller can surface an error to the user.
 */
export function generateQuarterlyReportPDF(data) {
  const {
    quarterStart, quarterEnd, quarterBase, dailyCapacity, holidays = [],
    holidayNames = {}, restrictedHolidayPool = [],
    totalWorkingDays, dailyRate, config, sprints, sprintResults, summary,
    reportMeta = {}, generatedAt, provisional, signed, shared, individual, eligibleTotal = totalWorkingDays,
  } = data;

  const doc = new jsPDF({ unit: "pt", format: "a4", compress: true });
  const pageW = doc.internal.pageSize.getWidth();
  const contentW = pageW - MARGIN.left - MARGIN.right;
  const stamp = generatedAt || new Date();
  const genLabel = stamp.toLocaleString("en-US", {
    day: "2-digit", month: "short", year: "numeric", hour: "2-digit", minute: "2-digit", timeZone: "Asia/Kolkata",
  }) + " IST";

  const periodLabel = `${fmtDate(quarterStart)}  -  ${fmtDate(quarterEnd)}`;
  const meta = { ...reportMeta };
  // The built-in PDF typeface cannot represent every script. Keep the name in the original script.
  const rasterName = /[^\u0000-\u00ff]/.test(meta.devName || "") && typeof document !== "undefined";
  if (rasterName) meta.devName = "";

  const locked = sprints.filter(s => s.locked).length;
  const open = sprints.length - locked;
  const scope = `${locked} locked sprint${locked === 1 ? "" : "s"}` +
    (open ? ` + ${open} open draft${open === 1 ? "" : "s"}` : "");
  const range = sprints.length === 1 ? `Sprint ${sprintDigits(sprints[0].number)}`
    : `Sprints ${sprintDigits(sprints[0].number)}-${sprintDigits(sprints.at(-1).number)}`;
  const type = individual ? "Provisional sprint" : provisional ? "Provisional" : "Full";

  heading(doc, `${type} performance report`, MARGIN.top + 9, 21);
  const subject = [meta.devName, meta.empId, periodLabel, range].filter(Boolean).join("   |   ");
  doc.setFont("helvetica", "normal").setFontSize(10).setTextColor(...MUTED);
  let nameWidth = 0;
  if (rasterName) {
    const canvas = document.createElement("canvas");
    const ctx = canvas.getContext("2d");
    ctx.font = "40px sans-serif";
    canvas.width = Math.ceil(ctx.measureText(reportMeta.devName).width) + 10;
    canvas.height = 74;
    ctx.font = "40px sans-serif";
    ctx.fillStyle = "#24344e";
    ctx.fillText(reportMeta.devName, 3, 49);
    nameWidth = Math.min(canvas.width / 4, contentW * 0.42);
    doc.addImage(canvas, "PNG", MARGIN.left, MARGIN.top + 19, nameWidth, 18.5);
    nameWidth += 10;
  }
  doc.text(clip(doc, subject, contentW - nameWidth), MARGIN.left + nameWidth, MARGIN.top + 31);
  scoreCallout(doc, data, scope, contentW);
  sprintComparison(doc, data, contentW, `${locked} locked` + (open ? `  |  ${open} open` : ""));
  addAnalyticsPages(doc, data, contentW, `${type} evaluation   |   ${scope}   |   ${range}`);
  addOutlook(doc, data, contentW);

  doc.addPage();
  let y = sectionTitle(doc, "Appendix - Report Summary", MARGIN.top);
  const identity = [
    ["Developer", rasterName ? "See page 1" : dash(meta.devName), "Employee ID", dash(meta.empId)],
    ["Financial Quarter", dash(meta.quarterLabel), "Date of joining", meta.doj ? fmtDate(meta.doj) : "-"],
    ["Evaluation period", periodLabel, "Generated", A(genLabel)],
  ];
  keyValueTable(doc, y, contentW, identity);
  y = doc.lastAutoTable.finalY + 26;

  /* ---------- section: evaluation parameters ---------- */
  y = sectionTitle(doc, provisional ? "Quarter Parameters and Completed Sprints" : "Evaluation Parameters", y);
  const avail = summarizeAvailability({ quarterStart, quarterEnd, holidays, holidayNames, restrictedHolidayPool, sprints });
  const holidayText = avail.companyHolidays.length
    ? `${avail.companyHolidays.length} (${avail.companyHolidays.map(h => fmtDate(h.date)).join(", ")})`
    : "None";
  const params = [
    ["Quarter start", fmtDate(quarterStart), "Base score", `${quarterBase}`],
    ["Quarter end", fmtDate(quarterEnd), "Daily capacity", `${dailyCapacity} hrs/day`],
    ["Work week", "Mon-Fri (Sat/Sun excluded)", "Productive days", `${totalWorkingDays}`],
    ["Sprints evaluated", `${sprints.length}`, "Daily rate", n4(dailyRate)],
    ["Days used", `${summary.tw} / ${eligibleTotal}`, "Included base", n2(summary.tb)],
    ["Eligible hours", `${(eligibleTotal * dailyCapacity).toFixed(0)} hrs`, provisional ? "Sprint holidays" : "Holidays", holidayText],
  ];
  keyValueTable(doc, y, contentW, params);
  y = doc.lastAutoTable.finalY + 26;

  /* ---------- section: availability & time off ---------- */
  if (avail.companyHolidays.length || avail.restrictedHolidays.length) {
    y = ensureSpace(doc, y, 150);
    y = sectionTitle(doc, "Holidays & Availability", y);

    const holidayLine = avail.companyHolidays.length
      ? avail.companyHolidays.map(h => `${h.name ? h.name + " - " : ""}${fmtDate(h.date)}${h.weekend ? " (weekend, no impact)" : ""}`).join(",  ")
      : "None in this period";
    const rhLine = avail.restrictedHolidays.length
      ? avail.restrictedHolidays.map(r => `${r.label ? r.label + " - " : ""}${fmtDate(r.date)}${r.sprintName ? ` (${r.sprintName})` : ""}`).join(",  ")
      : "None availed";
    const dilutedHrs = avail.dilutedDays * (Number(dailyCapacity) || 0);

    keyValueTable(doc, y, contentW, [
      ["Company holidays", holidayLine, "On weekend (no impact)", `${avail.weekendHolidays}`],
      ["Restricted holidays", rhLine, "Annual entitlement", "1 / calendar year"],
      ["Productive days lost", `${avail.dilutedDays} (~${dilutedHrs.toFixed(0)} hrs)`, "Basis", "Pro-rata to productive days"],
    ]);
    y = doc.lastAutoTable.finalY + 10;

    // Constructive framing: time away scales the target down, it is not a penalty.
    const note = avail.dilutedDays > 0
      ? "Scoring is pro-rata to productive days. Company holidays and restricted holidays reduce the point pool proportionally and are not attributed to the developer; measured per-day performance is unaffected."
      : "The recorded holidays fell on weekends, which are already non-working days, so they had no additional impact on productive days or the score.";
    doc.setFont("helvetica", "italic");
    doc.setFontSize(8.5);
    doc.setTextColor(...MUTED);
    const noteLines = doc.splitTextToSize(A(note), contentW);
    y = ensureSpace(doc, y, noteLines.length * 11);
    doc.text(noteLines, MARGIN.left, y);
    doc.setFont("helvetica", "normal");
    y += noteLines.length * 11 + 20;
  }

  /* ---------- section: weighting model ---------- */
  y = ensureSpace(doc, y, 252);
  y = sectionTitle(doc, "Weighting Model", y);
  y = paragraph(doc, [
    "The daily rate is the quarter base divided by productive days. Each sprint receives that rate times its productive days in the quarter. Each parameter earns its allocation times the band multiplier.",
    "Locked sprints retain the allocations and multipliers shown in Sprint Detail, even if the current weights below have changed.",
  ].join(" "), y, contentW) + 6;
  const w = config.weights;
  autoTable(doc, {
    startY: y,
    margin: MARGIN,
    head: [["Parameter", "Weight"]],
    body: rows([
      ["Planned Hours ((Completed + Collaboration) / Allotted hrs)", `${(w.ph * 100).toFixed(0)}%`],
      ["Code Quality (team-lead grade)", `${(w.cq * 100).toFixed(0)}%`],
      ["Efficiency (Tickets Marked Closed / Tickets Assigned)", `${(w.eff * 100).toFixed(0)}%`],
      ["Issue Persistence (Tickets Reopened / Tickets Marked Closed)", `${(w.ip * 100).toFixed(0)}%`],
    ]),
    foot: [["Total", `${(Object.values(w).reduce((a, b) => a + (Number(b) || 0), 0) * 100).toFixed(0)}%`]],
    ...tableTheme(),
    columnStyles: { 1: { halign: "right", cellWidth: 90 } },
    tableWidth: contentW,
  });
  y = doc.lastAutoTable.finalY + 26;

  /* ---------- section: per-sprint detail ---------- */
  y = ensureSpace(doc, y, 302);
  y = sectionTitle(doc, "Sprint Detail", y);

  sprintResults.forEach((r, i) => {
    const s = sprints[i];
    // Reserve the whole block so heading + table + base line never split across a page.
    y = ensureSpace(doc, y, 275);

    doc.setFont("helvetica", "bold");
    doc.setFontSize(11);
    doc.setTextColor(...NAVY);
    doc.text(clip(doc, r.name, contentW), MARGIN.left, y);
    doc.setFont("helvetica", "normal");
    doc.setFontSize(9);
    doc.setTextColor(...MUTED);
    doc.text(
      clip(doc, `${fmtDate(s.startDate)} - ${fmtDate(s.endDate)}   |   ${s.locked ? "Locked" : "Open"}${r.leaks ? "   |   spans quarter boundary" : ""}`, contentW),
      MARGIN.left, y + 13
    );
    y += 24;

    // inputs line (wraps if long so it never runs past the right margin)
    const inputs = [
      `Completed ${num(s.completedHours)}h`, `Collab ${num(s.collaborationHours)}h`,
      `Tickets Assigned ${num(s.assignedTickets)}`, `Tickets Marked Closed ${num(s.closedTickets)}`,
      `Tickets Reopened ${num(s.reopenedTickets)}`,
      `Grade ${dash(s.codeQuality)}`,
    ].join("   |   ");
    doc.setFont("helvetica", "normal");
    doc.setFontSize(8.5);
    doc.setTextColor(...MUTED);
    const inputLines = doc.splitTextToSize(A(inputs), contentW);
    doc.text(inputLines, MARGIN.left, y);
    y += inputLines.length * 11 + 1;

    // Non-working days inside this sprint's counted window (weekends + company
    // holidays + restricted holiday) — the same breakdown shown in the workspace.
    const effStart = s.sharesStartBoundary ? addDaysISO(s.startDate, 1) : s.startDate;
    if (s.startDate && s.endDate) {
      const sprintHols = sprintCompanyHolidays(s, holidays).sort();
      const parts = [`Weekends ${countWeekends(effStart, s.endDate)}`];
      if (sprintHols.length) {
        parts.push(`Company: ${sprintHols.map(d => `${holidayNames[d] || "Holiday"} ${fmtDate(d)}${isWeekend(d) ? " (wknd)" : ""}`).join(", ")}`);
      }
      if (s.restrictedHoliday) {
        const lbl = (restrictedHolidayPool || []).find(e => e.date === s.restrictedHoliday);
        parts.push(`Restricted: ${(lbl && lbl.label) || "holiday"} ${fmtDate(s.restrictedHoliday)}`);
      }
      const nwLines = doc.splitTextToSize(A(`Non-working days   ${parts.join("   |   ")}`), contentW);
      doc.setTextColor(...NAVY);
      doc.text(nwLines, MARGIN.left, y);
      doc.setTextColor(...MUTED);
      y += nwLines.length * 11 + 3;
    }

    autoTable(doc, {
      startY: y,
      margin: MARGIN,
      head: [["Parameter", "Allocated", "Band", "Multiplier", "Achieved"]],
      body: rows([
        ["Planned Hours", n2(r.phA), `${pct(r.phPct)} -> ${r.phB.label}`, mult(r.phM), n2(r.phAch)],
        ["Code Quality", n2(r.cqA), r.cqO.label, mult(r.cqM), n2(r.cqAch)],
        ["Efficiency", n2(r.effA), r.noAssigned ? "no tickets" : `${pct(r.effPct)} -> ${r.effB.label}`, mult(r.effM), n2(r.effAch)],
        ["Issue Persistence", n2(r.ipA), `${r.zeroClosed ? "No closed tickets" : pct(r.ipPct)} -> ${r.ipB.label}`, mult(r.ipM), n2(r.ipAch)],
      ]),
      foot: [["Sprint total", "", "", "", n2(r.total)]],
      ...tableTheme(),
      columnStyles: {
        0: { fontStyle: "bold", cellWidth: 108 },
        1: { halign: "right", cellWidth: 66 },
        3: { halign: "right", cellWidth: 72 },
        4: { halign: "right", cellWidth: 72, fontStyle: "bold" },
      },
    });
    y = doc.lastAutoTable.finalY + 6;

    doc.setFont("helvetica", "normal");
    doc.setFontSize(8);
    if (r.noActivity) {
      doc.setTextColor(...NEG);
      doc.text(clip(doc, "No hours or tickets recorded - sprint not scored.", contentW), MARGIN.left, y + 8);
    } else {
      doc.setTextColor(...MUTED);
      doc.text(
        clip(doc, `Base ${n2(r.bp)} pts  (${r.wdInQuarter}${r.leaks ? " in-quarter" : ""} productive days x ${n4(r.wdInQuarter > 0 ? r.bp / r.wdInQuarter : dailyRate)})   |   Allotted ${n2(r.ah)} hrs`, contentW),
        MARGIN.left, y + 8
      );
    }
    y += 26;
  });

  /* ---------- header + footer on every page ---------- */
  const status = !signed ? "UNSIGNED" : shared ? "ADMIN SIGNED | Verify PDF in calculator" : "LOCAL ADMIN | Verify in original browser";
  paintChrome(doc, { genLabel, meta, status, provisional });

  return { blob: doc.output("blob"), filename: reportFileName(sprints, meta.devName, stamp, provisional) };
}

/* ---- building blocks ---- */
// Sanitize a 2-D array of cells for the built-in font.
function rows(arr2d) {
  return arr2d.map(row => row.map(A));
}

function keyValueTable(doc, y, contentW, body) {
  autoTable(doc, {
    startY: y,
    margin: MARGIN,
    body: rows(body),
    theme: "plain",
    styles: { fontSize: 9.5, cellPadding: { top: 5, bottom: 5, left: 0, right: 8 }, textColor: INK },
    columnStyles: {
      0: { textColor: MUTED, fontStyle: "bold", cellWidth: contentW * 0.2 },
      1: { cellWidth: contentW * 0.3 },
      2: { textColor: MUTED, fontStyle: "bold", cellWidth: contentW * 0.2 },
      3: { cellWidth: contentW * 0.3 },
    },
  });
}

function sectionTitle(doc, text, y) {
  const w = doc.internal.pageSize.getWidth() - MARGIN.left - MARGIN.right;
  // Short navy tick + uppercase letter-spaced label — restrained consulting-report style.
  doc.setFillColor(...NAVY);
  doc.rect(MARGIN.left, y - 7, 3, 11, "F");
  doc.setFont("helvetica", "bold");
  doc.setFontSize(9);
  doc.setTextColor(...INK);
  doc.text(A(String(text).toUpperCase()), MARGIN.left + 10, y, { charSpace: 0.8 });
  doc.setDrawColor(...RULE);
  doc.setLineWidth(0.75);
  doc.line(MARGIN.left, y + 10, MARGIN.left + w, y + 10);
  return y + 26;
}

function tableTheme() {
  // Borderless zebra table with a navy header — clean, restrained, no gridlines.
  return {
    theme: "plain",
    styles: {
      fontSize: 9.5,
      cellPadding: { top: 7, bottom: 7, left: 10, right: 10 },
      textColor: INK, valign: "middle",
    },
    headStyles: {
      fillColor: NAVY, textColor: WHITE, fontStyle: "bold", fontSize: 8,
      halign: "left", cellPadding: { top: 8, bottom: 8, left: 10, right: 10 },
    },
    footStyles: {
      fillColor: [237, 242, 249], textColor: INK, fontStyle: "bold",
      cellPadding: { top: 8, bottom: 8, left: 10, right: 10 },
    },
    alternateRowStyles: { fillColor: [248, 250, 252] },
  };
}

function ensureSpace(doc, y, needed) {
  const limit = doc.internal.pageSize.getHeight() - MARGIN.bottom;
  if (y + needed > limit) {
    doc.addPage();
    return MARGIN.top;
  }
  return y;
}

function heading(doc, title, y, size = 14) {
  doc.setFont("helvetica", "bold").setFontSize(size).setTextColor(...INK);
  doc.text(title, MARGIN.left, y);
}

function paragraph(doc, text, y, width) {
  doc.setFont("helvetica", "normal").setFontSize(10).setTextColor(...MUTED);
  for (const line of doc.splitTextToSize(A(text), width)) {
    y = ensureSpace(doc, y, 4);
    doc.text(line, MARGIN.left, y);
    y += 14;
  }
  return y;
}

const difference = value => Math.abs(value) < 0.005 ? "0.00" : (value > 0 ? "+" : "") + n2(value);
const tone = value => value < 0 ? NEG : value > 0 ? POS : INK;

function scoreCallout(doc, { summary, sprints, sprintResults }, scope, width) {
  const { ta, tb } = summary;
  const x = MARGIN.left + 17;
  const y = MARGIN.top + 49;
  doc.setFillColor(...INK).roundedRect(MARGIN.left, y, width, 135, 10, 10, "F");
  doc.setFont("helvetica", "normal").setFontSize(10).setTextColor(...WHITE);
  doc.text("Points earned / included base", x, y + 32);
  doc.setFont("helvetica", "bold").setFontSize(31);
  const earnedWidth = Math.min(144, doc.getTextWidth(n2(ta)));
  doc.text(n2(ta), x, y + 69, { horizontalScale: earnedWidth / doc.getTextWidth(n2(ta)) });
  doc.setFontSize(14).setTextColor(209, 224, 249);
  doc.text(`/ ${n2(tb)}`, x + earnedWidth + 8, y + 69);
  const delta = ta - tb;
  const margin = tb <= 0 ? "No base allocated" : Math.abs(delta) < 0.005 ? "At base"
    : `${n2(Math.abs(delta))} points ${delta < 0 ? "below" : "above"} base`;
  doc.setFontSize(11).setTextColor(...(delta < 0 ? [255, 196, 139] : [101, 235, 211]));
  doc.text(margin, x, y + 90);
  doc.setFont("helvetica", "normal").setFontSize(9.5).setTextColor(209, 224, 249);
  doc.text(tb > 0 ? `${scope}  |  ${pct(100 * ta / tb)} of base` : scope, x, y + 111);

  // Plot the actual base for each sprint, including uneven allocations.
  const values = sprintResults.flatMap(r => [r.bp, r.total]);
  const min = Math.min(...values);
  const span = Math.max(...values) - min;
  const plotY = value => y + 78 - (span ? (value - min) / span : 0.5) * 45;
  const count = sprints.length;
  const step = 184 / Math.max(1, count - 1);
  const labelStep = Math.ceil(42 / step);
  const plotX = i => MARGIN.left + width - 131 + (i - (count - 1) / 2) * step;
  doc.setDrawColor(140, 163, 191).setLineWidth(1).setLineDashPattern([3, 3], 0);
  const base = sprintResults[0].bp;
  if (sprintResults.every(r => r.bp === base)) {
    const target = plotY(base);
    const right = MARGIN.left + width - 24;
    doc.line(right - 214, target, right, target);
    const label = `Base ${+n2(base)}`;
    doc.setFontSize(8.5).text(label, right + 4, y + 14, { align: "right" });
    const key = right - doc.getTextWidth(label);
    doc.line(key - 17, y + 11, key, y + 11);
  } else {
    for (let i = 1; i < count; i++) {
      doc.line(plotX(i - 1), plotY(sprintResults[i - 1].bp), plotX(i), plotY(sprintResults[i].bp));
    }
  }
  doc.setLineDashPattern([], 0);
  sprintResults.forEach((r, i) => {
    const px = plotX(i), py = plotY(r.total);
    const color = sprints[i].locked ? [125, 211, 252] : [255, 208, 138];
    if (i) {
      const draft = !sprints[i].locked || !sprints[i - 1].locked;
      doc.setDrawColor(...color).setLineWidth(2.2).setLineDashPattern(draft ? [4, 3] : [], 0);
      doc.line(plotX(i - 1), plotY(sprintResults[i - 1].total), px, py);
      doc.setLineDashPattern([], 0);
    }
    doc.setFillColor(...color).setDrawColor(...INK).setLineWidth(1).circle(px, py, Math.min(3.2, step / 3), "FD");
    if (i !== count - 1 && (i % labelStep || i + labelStep >= count)) return;
    doc.setFont("helvetica", "bold").setFontSize(9).setTextColor(...WHITE);
    const score = String(+r.total.toFixed(1));
    if (step >= 30 && doc.getTextWidth(score) <= 38) {
      doc.text(score, px, py + (r.total < r.bp ? 14 : -9), { align: "center" });
    }
    doc.setFont("helvetica", "normal").setFontSize(8.5).setTextColor(...color);
    doc.text(sprintDigits(sprints[i].number) + (sprints[i].locked ? "" : " open"), px, y + 112, { align: "center" });
  });
}

function sprintComparison(doc, { sprints, sprintResults, insights, summary }, width, counts) {
  heading(doc, "What shaped the score", 313);
  let y = paragraph(doc, insights.explanation, 333, width * 0.82) + 11;
  const { drivers } = insights;
  const peak = Math.max(0.01, ...drivers.map(d => Math.abs(d.delta)));
  const col = (width + 14) / Math.max(1, drivers.length);
  drivers.forEach(({ label, delta }, i) => {
    const x = MARGIN.left + i * col;
    doc.setFont("helvetica", "normal").setFontSize(9.5).setTextColor(...MUTED).text(A(label), x, y);
    doc.setFont("helvetica", "bold").setFontSize(14).setTextColor(...tone(delta));
    doc.text(`${difference(delta)} pts`, x, y + 20);
    doc.setFillColor(...RULE).roundedRect(x, y + 30, col - 14, 4, 2, 2, "F");
    const mid = x + (col - 14) / 2;
    doc.setFillColor(...tone(delta)).rect(mid, y + 30, (col - 14) * 0.46 * delta / peak, 4, "F");
    doc.setDrawColor(...MUTED).setLineWidth(0.6).line(mid, y + 28, mid, y + 36);
  });
  y += drivers.length ? 65 : 8;
  heading(doc, "Sprint comparison", y);
  doc.setFont("helvetica", "normal").setFontSize(9.5).setTextColor(...MUTED);
  doc.text(counts, MARGIN.left + width, y, { align: "right" });
  const low = Math.min(0, ...sprintResults.map(r => r.total));
  const high = Math.max(0.01, ...sprintResults.flatMap(r => [r.bp, r.total]));
  autoTable(doc, {
    startY: y + 13, margin: MARGIN, theme: "plain", showFoot: "lastPage",
    head: [["Sprint", "Status", "Score vs base", "Base", "Earned", "Difference"]],
    body: rows(sprintResults.map((r, i) => [
      [sprintDigits(sprints[i].number), sprints[i].nickname].filter(Boolean).join("  "),
      sprints[i].locked ? "Locked" : "Open", r.bp > 0 ? "" : "-",
      n2(r.bp), n2(r.total), difference(r.total - r.bp),
    ])),
    foot: [["Total", "", "", n2(summary.tb), n2(summary.ta), difference(summary.ta - summary.tb)]],
    styles: { fontSize: 10, textColor: INK, cellPadding: sprints.length > 4 ? 5 : 8, halign: "right", valign: "middle" },
    headStyles: { fillColor: ALT, textColor: MUTED, fontSize: 9, fontStyle: "normal" },
    footStyles: { fillColor: ALT, textColor: INK, fontStyle: "bold" },
    bodyStyles: { lineWidth: { bottom: 0.6 }, lineColor: RULE },
    columnStyles: {
      0: { halign: "left", overflow: "ellipsize" }, 1: { cellWidth: 60 },
      2: { cellWidth: 115 }, 3: { cellWidth: 65 }, 4: { cellWidth: 65, fontStyle: "bold" }, 5: { cellWidth: 88 },
    },
    didParseCell({ section, cell, column }) {
      if (column.index === 0) cell.styles.halign = "left";
      if (column.index === 5 && section !== "head") cell.styles.textColor = tone(Number(cell.raw));
      if (cell.raw === "Open") cell.styles.textColor = [166, 73, 0];
    },
    didDrawCell({ section, row, cell, column }) {
      if (section !== "body" || column.index !== 2 || cell.raw) return;
      const unit = (cell.width - 16) / (high - low);
      const zero = cell.x + 8 - low * unit;
      const cy = cell.y + cell.height / 2;
      const { total, bp } = sprintResults[row.index];
      doc.setFillColor(...RULE).roundedRect(cell.x + 8, cy - 3.5, cell.width - 16, 7, 2, 2, "F");
      doc.setFillColor(...(total < 0 ? NEG : ACCENT)).rect(zero, cy - 3.5, total * unit, 7, "F");
      doc.setDrawColor(...INK).setLineWidth(1.5).line(zero + bp * unit, cy - 6, zero + bp * unit, cy + 6);
    },
  });
  y = ensureSpace(doc, doc.lastAutoTable.finalY + 17, 94);
  y = paragraph(doc, insights.comparison, y, width * 0.82) + 10;
  doc.setDrawColor(...RULE).setLineWidth(1).line(MARGIN.left, y, MARGIN.left + width, y);
  heading(doc, "What to review", y + 20, 12);
  paragraph(doc, insights.review, y + 38, width);
}

/* ---- Analytics charts (rendered off-screen to PNG, embedded in the report) ---- */
const CHART_RENDER = 2;    // canvas pixels per PDF point (crisp on print)
const CHART_FONT_SCALE = 1.6;

// Render a Chart.js config to a white-backed PNG data URL at (w x h) device pixels.
function chartPng(config, w, h) {
  const canvas = document.createElement("canvas");
  canvas.width = w; canvas.height = h;
  const cfg = {
    ...config,
    options: { ...(config.options || {}), responsive: false, animation: false, maintainAspectRatio: false, devicePixelRatio: 1 },
    plugins: [{
      id: "whiteBg",
      beforeDraw: (c) => { const x = c.ctx; x.save(); x.globalCompositeOperation = "destination-over"; x.fillStyle = "#ffffff"; x.fillRect(0, 0, c.width, c.height); x.restore(); },
    }],
  };
  const chart = new ChartJS(canvas, cfg);
  const url = canvas.toDataURL("image/png", 1.0);
  chart.destroy();
  return url;
}

function addAnalyticsPages(doc, { sprintResults, sprints, insights }, width, scope) {
  const charts = reportCharts(sprintResults, sprints, false, { scale: CHART_FONT_SCALE, animate: false });
  const half = (width - 16) / 2;
  const panel = (i, x, y, w = half) => {
    const { title, config, empty } = charts[i];
    doc.setDrawColor(...RULE).setLineWidth(1).line(x, y, x + w, y);
    doc.setFont("helvetica", "bold").setFontSize(12).setTextColor(...INK).text(A(title), x, y + 24);
    let message = empty;
    if (config) {
      try {
        const png = chartPng(config, Math.round(w * CHART_RENDER), 342);
        doc.addImage(png, "PNG", x, y + 34, w, 171);
        message = "";
      } catch (err) {
        console.error(`Could not render ${title}`, err);
        message = "Chart unavailable. See Sprint Detail for the underlying values.";
      }
    }
    doc.setFont("helvetica", "normal").setFontSize(9.5).setTextColor(...MUTED);
    if (message) doc.text(doc.splitTextToSize(A(message), w), x, y + 55);
    if (config) doc.text(doc.splitTextToSize(A(insights.captions[i]), w), x, y + 228, { lineHeightFactor: 1.4 });
  };
  const left = MARGIN.left;
  const right = left + half + 16;
  doc.addPage();
  heading(doc, "Score breakdown", MARGIN.top + 4);
  paragraph(doc, scope, 123, width);
  paragraph(doc, charts[0].config ? "The dashed base line shows the target for each sprint. Scores use each sprint's own allocation."
    : "The score charts need activity that earns points.", 143, width);
  panel(0, left, 163);
  panel(1, right, 163);
  panel(2, left, 438);
  panel(3, right, 438);

  doc.addPage();
  heading(doc, "Hours and tickets", MARGIN.top + 4);
  paragraph(doc, scope, 123, width);
  paragraph(doc, "Hours include completed work and collaboration. Efficiency measures tickets marked closed as a share of tickets assigned.", 143, width * 0.8);
  panel(4, left, 178, width);
  panel(5, left, 451);
  panel(6, right, 451);
}

function addOutlook(doc, { insights, reportMeta, signed, shared, verificationUrl, verificationQr }, width) {
  doc.addPage();
  heading(doc, "Performance outlook", MARGIN.top + 4, 18);
  let y = 140;
  for (const [label, text] of [
    ["Growth", insights.growth],
    ["Consistency", insights.consistency],
    ["Quarter estimate", insights.forecast],
    ["Points needed", insights.recovery],
    ["Data to check", insights.warnings.join("\n")],
    ["Manager observations", reportMeta?.observations],
    ["Development goals", reportMeta?.goals],
  ]) {
    if (!text?.trim()) continue;
    y = ensureSpace(doc, y, 40);
    heading(doc, label, y, 12);
    y = paragraph(doc, text.trim().replace(/\n{3,}/g, "\n\n"), y + 17, width) + 15;
  }
  y = ensureSpace(doc, y, 80);
  doc.setDrawColor(...RULE).setLineWidth(1).line(MARGIN.left, y - 12, MARGIN.left + width, y - 12);
  heading(doc, "Report verification", y + 8, 12);
  const instructions = !signed ? "This report is unsigned. It has no Admin signature to verify."
    : shared ? "Open the verifier and select the original PDF. Only a matching file fingerprint confirms the Admin signature."
    : "Select this PDF in the calculator's verifier in the original browser profile. The signature is stored locally.";
  paragraph(doc, instructions, y + 26, width - 85);
  if (shared && verificationUrl) {
    if (verificationQr) doc.addImage(verificationQr, "PNG", MARGIN.left + width - 72, y - 3, 72, 72);
    doc.setTextColor(...ACCENT);
    doc.textWithLink(clip(doc, verificationUrl, width - 85), MARGIN.left, y + 60, { url: verificationUrl });
  }
}

function paintChrome(doc, { genLabel, meta = {}, status, provisional }) {
  const pages = doc.internal.getNumberOfPages();
  const pageW = doc.internal.pageSize.getWidth();
  const pageH = doc.internal.pageSize.getHeight();
  for (let p = 1; p <= pages; p++) {
    doc.setPage(p);

    /* header */
    const hy = 52;
    doc.setFillColor(...ACCENT);
    doc.roundedRect(MARGIN.left, hy - 16, 26, 26, 5, 5, "F");
    doc.setTextColor(...WHITE);
    doc.setFont("helvetica", "bold");
    doc.setFontSize(11);
    doc.text("DE", MARGIN.left + 13, hy + 1, { align: "center" });

    doc.setTextColor(...INK);
    doc.setFont("helvetica", "bold");
    doc.setFontSize(11);
    doc.text(provisional ? "Performance Evaluation Centre | PROVISIONAL" : "Performance Evaluation Centre", MARGIN.left + 36, hy - 3);
    doc.setFont("helvetica", "normal");
    doc.setFontSize(8);
    doc.setTextColor(...MUTED);
    // Show the developer/employee on the running header when provided.
    const headerRight = meta.devName
      ? `${A(meta.devName)}${meta.empId ? `  |  ${A(meta.empId)}` : ""}`
      : meta.empId ? A(meta.empId) : "Developer Sprint Evaluation";
    doc.text(clip(doc, headerRight, pageW - MARGIN.left - MARGIN.right - 190), MARGIN.left + 36, hy + 8);

    doc.setFontSize(8);
    doc.setTextColor(...MUTED);
    doc.text(`Generated ${A(genLabel)}`, pageW - MARGIN.right, hy - 3, { align: "right" });

    doc.setDrawColor(...RULE);
    doc.setLineWidth(0.8);
    doc.line(MARGIN.left, hy + 20, pageW - MARGIN.right, hy + 20);

    /* footer */
    const fy = pageH - 27;
    doc.setDrawColor(...RULE);
    doc.line(MARGIN.left, fy - 10, pageW - MARGIN.right, fy - 10);
    doc.setFontSize(7.5);
    doc.setTextColor(...MUTED);
    doc.text(`Confidential | ${status}`, MARGIN.left, fy);
    doc.text(`Page ${p} of ${pages}`, pageW / 2, fy, { align: "center" });
    doc.text(`Performance Evaluation Centre v${APP_VERSION}`, pageW - MARGIN.right, fy, { align: "right" });
  }
}

function num(v) {
  const n = parseFloat(v);
  return Number.isFinite(n) ? n : 0;
}

/** Truncate a single-line string with an ellipsis so it never runs past maxWidth.
 *  Sanitizes for the built-in font; caller must set the font/size first. */
function clip(doc, text, maxWidth) {
  let t = A(text);
  if (!t) return "";
  if (doc.getTextWidth(t) <= maxWidth) return t;
  while (t.length > 1 && doc.getTextWidth(t + "...") > maxWidth) t = t.slice(0, -1);
  return t + "...";
}
