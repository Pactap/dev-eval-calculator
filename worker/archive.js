import { reviveConfig } from "../src/configValidation.js";
import { DEFAULT_CONFIG } from "../src/constants.js";
import { approvalError, assembleSnapshots, recheckSnapshot } from "../src/lifecycle.js";
import { fingerprint } from "../src/reportSignatures.js";
import { normalizeEmpId } from "../src/restrictedHolidays.js";
import { readDevelopers } from "./directory.js";
import { DOCUMENT_LIMIT } from "./storage.js";

const PDF_LIMIT = 5 * DOCUMENT_LIMIT;
const CHUNK = 500 * 1024;
export const ARCHIVE_LIMIT = 7 * DOCUMENT_LIMIT;
const error = (message, status = 400) => Response.json({ message }, { status });
const conflict = message => error(message, 409);
const stale = () => conflict("History changed. Refresh and compare again.");
const size = data => new TextEncoder().encode(JSON.stringify(data)).length;
const same = (a, b) => JSON.stringify(a) === JSON.stringify(b);
const period = ({ plan }) => [plan.quarterStart, plan.quarterEnd].join("/");
const slot = snapshot => snapshot.scope === "sprint" ? snapshot.sprints[0].slotKey : snapshot.scope;
const snapshotKey = id => "snapshot:" + id;
const chunkKey = (id, n) => "original:" + id + ":" + n;
const withdrawn = () => conflict("This report or its evidence was withdrawn.");
const explain = () => error("Provide a reason of up to 256 characters.");

// Notes, display labels, locking and PDF creation time do not change the work.
function workKey(row) {
  return JSON.stringify([row.slotKey, row.sharesStartBoundary, row.days, row.completedHours, row.collaborationHours, row.assignedTickets,
    row.closedTickets, row.reopenedTickets, row.codeQuality, row.restrictedHoliday]);
}

function matchesLedger(snapshot, ledger) {
  const usage = ledger[normalizeEmpId(snapshot.developer.empId)] ?? {};
  return snapshot.sprints.every(({ days, restrictedHoliday }) =>
    (!restrictedHoliday || usage[restrictedHoliday.slice(0, 4)]?.date === restrictedHoliday) &&
    !days.some(date => usage[date.slice(0, 4)]?.date === date));
}

async function download(store, report, duplicate = false) {
  if (!report) return error("Report not found.", 404);
  if (report.withdrawn) return withdrawn();
  const { id, sha256, filename, chunks } = report;
  const keys = Array.from({ length: chunks }, (_, i) => chunkKey(id, i));
  const values = await store.ctx.storage.get(keys);
  if (values.size !== chunks) return error("The archived original is missing.", 503);
  const file = new Blob(keys.map(key => values.get(key)));
  if (await fingerprint(file) !== sha256 || !await store.report(sha256)) {
    return error("The archived original failed verification.", 503);
  }
  const bytes = new Uint8Array(await file.arrayBuffer());
  let binary = "";
  for (let i = 0; i < bytes.length; i += 8192) binary += String.fromCharCode(...bytes.subarray(i, i + 8192));
  return Response.json({ id, filename, sha256, verified: true, pdf: btoa(binary), ...(duplicate && { duplicate }) });
}

async function loadReports(storage, reports) {
  const loaded = [];
  for (let i = 0; i < reports.length; i += 64) {
    const batch = reports.slice(i, i + 64);
    const entries = await storage.get(batch.map(r => snapshotKey(r.id)));
    for (const report of batch) {
      const { snapshot, workIds } = entries.get(snapshotKey(report.id));
      loaded.push({ ...report, snapshot, workIds });
    }
  }
  return loaded;
}

function resultOf(selected) {
  if (selected.length === 1 && selected[0].snapshot.scope === "full") return selected[0].snapshot;
  return assembleSnapshots(selected.map(r => r.snapshot));
}

async function save(store, data, developer, ledger, key, state, reports, reason) {
  const { pdf, expectedRevision } = data;
  if (!developer.active || developer.pending) return conflict("Select an active developer.");
  if (typeof data.filename !== "string" || !/^[^\\/:*?"<>|\u0000-\u001f]{1,200}\.pdf$/i.test(data.filename)) {
    return error("Use a PDF filename without a path.");
  }
  if (typeof pdf !== "string" || pdf.length > Math.ceil(PDF_LIMIT / 3) * 4) return error("PDF limit is 5 MiB.", 413);
  let binary;
  try { binary = atob(pdf); } catch { return error("Invalid PDF encoding."); }
  if (binary.length > PDF_LIMIT || !binary.startsWith("%PDF-") || !binary.trimEnd().endsWith("%%EOF")) {
    return error("Expected an original PDF.");
  }
  let snapshot;
  try {
    if (size(data.snapshot) > 256 * 1024 ||
        size(data.snapshot.plan.config.holidays) * data.snapshot.sprints.length > 256 * 1024) {
      return error("Snapshot limit is 256 KiB.", 413);
    }
    snapshot = recheckSnapshot(data.snapshot, developer);
    if (!same(data.snapshot, snapshot)) return error("Report data changed. Review and generate the PDF again.");
    if (snapshot.scope !== "full") {
      for (const [i, sprint] of snapshot.sprints.entries()) {
        const issue = approvalError({ ...snapshot, scope: "sprint", sprints: [sprint], sprintResults: [snapshot.sprintResults[i]] });
        if (issue) return error(issue);
      }
    }
  } catch (e) { return error(e.message); }
  const history = reports.filter(r => period(r.snapshot) === period(snapshot));
  const duplicate = history.find(r => same(snapshot, r.snapshot));
  if (duplicate) return download(store, duplicate, true);
  if (expectedRevision !== undefined && expectedRevision !== state.revision) return stale();
  if (!matchesLedger(snapshot, ledger)) return conflict("Check this developer’s restricted holiday usage.");
  const latest = history.at(-1);
  const changedPlan = latest && !same(latest.snapshot.plan, snapshot.plan);
  if (!latest || changedPlan) {
    const { value } = await store.read("scoring");
    if (!same(snapshot.plan.config, reviveConfig(value ?? DEFAULT_CONFIG))) {
      return conflict("Shared settings changed. Reload and review the scoring basis.");
    }
  }
  const prior = history.findLast(r => slot(r.snapshot) === slot(snapshot));
  const previous = changedPlan ? latest : prior;
  if (previous && expectedRevision === undefined) {
    return Response.json({ conflict: true, revision: state.revision, previous });
  }
  if (previous && !reason) return explain();
  const id = crypto.randomUUID();
  const version = (prior?.version ?? 0) + 1;
  const filename = data.filename.slice(0, -4) + "-v" + version + "-" + id.slice(0, 8) + ".pdf";
  const planVersion = (latest?.planVersion ?? 0) + Number(!latest || changedPlan);
  if (changedPlan) state.approved = state.approved.filter(id => !history.some(r => r.id === id));
  const work = new Map();
  for (const item of history) {
    if (item.snapshot.scoringVersion !== snapshot.scoringVersion ||
        item.snapshot.plan.quarterBase !== snapshot.plan.quarterBase ||
        item.snapshot.plan.dailyCapacity !== snapshot.plan.dailyCapacity ||
        !same(item.snapshot.plan.config, snapshot.plan.config)) continue;
    item.snapshot.sprints.forEach((row, i) => work.set(workKey(row), item.workIds[i]));
  }
  const workIds = snapshot.sprints.map((row, i) => work.get(workKey(row)) ?? id + "/" + i);
  if (history.some(r => r.withdrawn && r.snapshot.scope === "sprint" && workIds.includes(r.workIds[0]))) return withdrawn();
  const bytes = new Uint8Array(binary.length);
  for (let i = 0; i < bytes.length; i++) bytes[i] = binary.charCodeAt(i);
  const sha256 = await fingerprint(new Blob([bytes]));
  const createdAt = new Date().toISOString();
  const chunks = Math.ceil(bytes.length / CHUNK);
  state.reports.push({ id, version, planVersion, createdAt, filename, sha256, chunks });
  if (previous) state.decisions.push({ action: "save", reportIds: [id], reason, createdAt });
  state.revision++;
  state.bytes += size({ snapshot, workIds });
  if (state.reports.length > 500 || state.bytes > 8 * DOCUMENT_LIMIT || size(state) > DOCUMENT_LIMIT / 2) {
    return error("Developer archive is full. Contact the administrator.", 413);
  }
  const records = { [key]: state, [snapshotKey(id)]: { snapshot, workIds } };
  for (let i = 0; i < chunks; i++) records[chunkKey(id, i)] = bytes.slice(i * CHUNK, (i + 1) * CHUNK);
  if (!await store.report(sha256, records)) return error("Report signing failed.", 503);
  return Response.json({ id, filename, pdf, sha256, verified: true, duplicate: false });
}

export async function archive(store, data, ledger) {
  const { action, developerId, developerRevision, reportIds, expectedRevision } = data ?? {};
  if (!["save", "history", "download", "approve", "confirm", "withdraw"].includes(action)) return error("Choose an archive action.");
  const developer = (await readDevelopers(store)).find(d => d.id === developerId);
  if (!developer || developer.revision !== developerRevision) return conflict("Developer changed. Refresh and review.");
  const key = "archive:" + developerId;
  const { storage } = store.ctx;
  const state = await storage.get(key) ?? { revision: 0, bytes: 0, reports: [], approved: [], official: [], decisions: [] };
  if (action === "download") return download(store, state.reports.find(r => r.id === data.reportId));
  const reports = await loadReports(storage, state.reports);
  const byId = id => reports.find(r => r.id === id);
  if (action === "history") {
    const assembled = await loadReports(storage, state.official.filter(o => o.resultId).map(o => ({ id: o.resultId })));
    const official = state.official.map(entry => {
      const snapshot = entry.resultId ? assembled.find(r => r.id === entry.resultId).snapshot : byId(entry.reportIds[0]).snapshot;
      const needsReview = entry.needsReview || !matchesLedger(snapshot, ledger) || !same(snapshot.plan.intervals, developer.intervals);
      return { ...entry, snapshot, needsReview };
    });
    return Response.json({ ...state, reports, official });
  }
  if (data.reason !== undefined && (typeof data.reason !== "string" || data.reason.length > 256)) return explain();
  const reason = data.reason?.trim() ?? "";
  if (action === "save") return save(store, data, developer, ledger, key, state, reports, reason);
  if (expectedRevision !== state.revision) return stale();
  if (!Array.isArray(reportIds) || !reportIds.length || reportIds.length > reports.length ||
      (action !== "confirm" && reportIds.length !== 1) || new Set(reportIds).size !== reportIds.length) {
    return error("Choose each report once.");
  }
  const selected = reportIds.map(byId);
  if (selected.some(r => !r || r.withdrawn)) return withdrawn();
  const [first] = selected;
  const decision = { action, reportIds, reason, createdAt: new Date().toISOString() };
  const changes = { [key]: state };
  if (action === "withdraw") {
    if (!reason) return explain();
    for (const report of state.reports) {
      if (report.id === first.id || (first.snapshot.scope === "sprint" && byId(report.id).workIds.includes(first.workIds[0]))) {
        report.withdrawn = true;
      }
    }
    const active = id => !state.reports.find(r => r.id === id).withdrawn;
    state.approved = state.approved.filter(active);
    state.official = state.official.filter(entry => entry.reportIds.every(active));
  } else {
    if (selected.some(r => r.snapshot.developer.revision !== developer.revision)) {
      return conflict("The developer profile changed. Review and reissue the affected reports before approval.");
    }
    const inPeriod = r => period(r.snapshot) === period(first.snapshot);
    const latest = reports.findLast(inPeriod);
    if (selected.some(r => !inPeriod(r) || r.planVersion !== latest.planVersion)) return conflict("Choose the active plan.");
    const official = state.official.find(entry => inPeriod(byId(entry.reportIds[0])));
    const approved = state.approved.map(byId).filter(inPeriod);
    const single = first.snapshot.scope === "sprint";
    if (action === "approve" && !single) return error("Choose one individual sprint.");
    if (action === "confirm" && !(first.snapshot.scope === "full" && selected.length === 1) &&
        (!single || approved.length !== selected.length || !approved.every(r => reportIds.includes(r.id)))) {
      return error("Choose a full report or the complete approved sprint set.");
    }
    let snapshot;
    try {
      snapshot = action === "approve" ? first.snapshot : resultOf(selected);
      if (!same(recheckSnapshot(snapshot, developer), snapshot)) return conflict("Report data changed.");
      const issue = approvalError(snapshot);
      if (issue) return error(issue);
    } catch (e) { return error(e.message); }
    if (!matchesLedger(snapshot, ledger)) return conflict("Review restricted holiday usage before approval.");
    if (action === "approve") {
      const old = approved.find(r => slot(r.snapshot) === slot(snapshot));
      if (old && !reason) return explain();
      state.approved = state.approved.filter(id => id !== old?.id);
      state.approved.push(first.id);
      if (official && !official.reportIds.some(id => byId(id).workIds.includes(first.workIds[0]))) official.needsReview = true;
    } else {
      const { quarterStart, quarterEnd } = snapshot.plan;
      const overlap = state.official.some(entry => {
        const plan = byId(entry.reportIds[0]).snapshot.plan;
        return entry !== official && plan.quarterStart <= quarterEnd && plan.quarterEnd >= quarterStart;
      });
      if (overlap) return conflict("Another official period overlaps these dates.");
      if (!reason && (official || approved.some(r => !selected.some(s => s.workIds.includes(r.workIds[0]))))) return explain();
      state.official = state.official.filter(entry => entry !== official);
      // Freeze the assembled result so later scoring changes cannot rewrite a confirmed period.
      if (single) {
        const bytes = size(snapshot);
        if (bytes > 256 * 1024 || state.bytes + bytes > 8 * DOCUMENT_LIMIT) {
          return error("The confirmed snapshot would exceed archive storage limits.", 413);
        }
        state.bytes += bytes;
        decision.resultId = crypto.randomUUID();
        changes[snapshotKey(decision.resultId)] = { snapshot };
      }
      state.official.push({ reportIds, resultId: decision.resultId });
    }
  }
  state.decisions.push(decision);
  state.revision++;
  if (size(state) > DOCUMENT_LIMIT) return error("Decision history is full.", 413);
  await storage.put(changes);
  return Response.json({ ok: true });
}
