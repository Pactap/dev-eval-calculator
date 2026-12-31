import { reviveConfig, validateConfig } from "../src/configValidation.js";
import { DEFAULT_CONFIG } from "../src/constants.js";
import { approvalError, assembleSnapshots, normalizeFeedback, observations, recheckSnapshot, samePlan, scoringBasis } from "../src/lifecycle.js";
import { fingerprint, validReportId } from "../src/reportSignatures.js";
import { normalizeEmpId } from "../src/restrictedHolidays.js";
import { completedSprints } from "../src/scoring.js";
import { isISODate, istDate, validPeriod } from "../src/utils.js";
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
const period = ({ quarterStart, quarterEnd }) => [quarterStart, quarterEnd].join("/");
const slot = snapshot => snapshot.scope === "sprint" ? snapshot.sprints[0].slotKey : snapshot.scope;
const snapshotKey = id => "snapshot:" + id;
const chunkKey = (id, n) => "original:" + id + ":" + n;
const withdrawn = () => conflict("This report or its evidence was withdrawn.");
const explain = () => error("Provide a reason of up to 256 characters.");

// Notes, display labels, locking and PDF creation time do not change the work.
function indexWork(work, report, snapshot) {
  // Match prior links by credited days, independent of employment edits outside the sprint.
  const basis = snapshot.scoringVersion + "/" + scoringBasis(snapshot.plan);
  if (!work.has(basis)) work.set(basis, new Map());
  const ids = work.get(basis);
  const workIds = snapshot.sprints.map((row, i) => {
    const key = JSON.stringify([row.slotKey, row.sharesStartBoundary, row.days, observations(row, true),
      row.codeQuality, row.restrictedHoliday]);
    if (!ids.has(key)) ids.set(key, report.workIds?.[i] ?? report.id + "/" + i);
    return ids.get(key);
  });
  return { period: period(snapshot.plan), slot: slot(snapshot), workIds };
}

function content(snapshot, issued) {
  const { sprints, plan, scope } = snapshot;
  // For identical inputs the completed set alone determines changes to the printed outlook.
  const completed = scope === "full" && completedSprints(sprints, plan.quarterStart, plan.quarterEnd, istDate(issued))
    .map(row => row.slotKey);
  return JSON.stringify({ ...snapshot, feedback: normalizeFeedback(snapshot.feedback),
    sprints: sprints.map(row => ({ ...row, ...observations(row, true) })), completed });
}

function matchesLedger(snapshot, ledger, developer) {
  const usage = ledger[normalizeEmpId(developer.empId)] ?? {};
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

function withdraw(state, report, scope) {
  report.withdrawn = true;
  if (scope === "sprint") {
    for (const related of state.reports) {
      if (related.workIds.includes(report.workIds[0])) related.withdrawn = true;
    }
  }
  const active = new Set(state.reports.filter(r => !r.withdrawn).map(r => r.id));
  state.approved = state.approved.filter(id => active.has(id));
  state.official = state.official.filter(entry => entry.reportIds.every(id => active.has(id)));
}

function resultOf(selected) {
  if (selected.length === 1 && selected[0].snapshot.scope === "full") return selected[0].snapshot;
  return assembleSnapshots(selected.map(r => r.snapshot));
}

// Check the jsPDF export format on issuance only. Historical files retain their original bytes.
function validOriginal(binary, verificationId, origins) {
  const trailer = /\n\/ID \[ <([A-F0-9]{32})> <\1> \]\n>>\nstartxref\n(\d+)\n%%EOF\s*$/.exec(binary.slice(-256));
  if (!/^%PDF-\d\.\d\n/.test(binary) || !trailer || !binary.startsWith("xref\n0 ", Number(trailer[2]))) return false;
  if (verificationId !== undefined && (!validReportId(verificationId) || verificationId !== trailer[1])) return false;

  const link = "\n<</Type /Annot /Subtype /Link /Rect [";
  const start = binary.indexOf(link);
  if (start < 0) return verificationId === undefined;
  if (binary.indexOf(link, start + 1) >= 0) return false;
  const uri = /\/A <<\/S \/URI \/URI \(([^()\r\n]+)\) >> >>/.exec(binary.slice(start, start + 4096));
  if (!uri) return false;
  let url;
  try { url = new URL(uri[1]); } catch { return false; }
  const hash = verificationId === undefined ? "#verify" : "#verify/" + verificationId;
  return ["http:", "https:"].includes(url.protocol) && uri[1] === url.origin + url.pathname + hash &&
    (origins || "").split(",").some(origin => origin.trim() === url.origin);
}

async function save(store, data, developer, ledger, key, state, loadReports, reason) {
  const { pdf, expectedRevision, reviewedRevision, verificationId } = data;
  if (!developer.active || developer.pending) return conflict("Select an active developer.");
  if ((verificationId !== undefined || reviewedRevision !== undefined) && reviewedRevision !== state.revision) return stale();
  if (typeof data.filename !== "string" || !/^[^\\/:*?"<>|\u0000-\u001f]{1,200}\.pdf$/i.test(data.filename)) {
    return error("Use a PDF filename without a path.");
  }
  if (typeof pdf !== "string" || pdf.length > Math.ceil(PDF_LIMIT / 3) * 4) return error("PDF limit is 5 MiB.", 413);
  let binary;
  try { binary = atob(pdf); } catch { return error("Invalid PDF encoding."); }
  if (binary.length > PDF_LIMIT) return error("PDF limit is 5 MiB.", 413);
  if (!validOriginal(binary, verificationId, store.env.ALLOWED_ORIGINS)) {
    return error("Expected an original PDF with a matching verification link.");
  }
  let snapshot;
  try {
    const { plan, sprints } = data.snapshot;
    if (size(data.snapshot) > 256 * 1024 ||
        (validPeriod(plan.quarterStart, plan.quarterEnd, 367) && size(plan.config.holidays) * sprints.length > 256 * 1024)) {
      return error("Snapshot limit is 256 KiB.", 413);
    }
    snapshot = recheckSnapshot(data.snapshot, developer);
    if (!same(data.snapshot, snapshot)) return error("Report data changed. Review and generate the PDF again.");
    // Canonicalize only new writes. Approval rechecks must preserve older snapshots exactly.
    snapshot.feedback = normalizeFeedback(snapshot.feedback);
    if (snapshot.scope !== "full") {
      for (const [i, sprint] of snapshot.sprints.entries()) {
        const issue = approvalError({ ...snapshot, scope: "sprint", sprints: [sprint], sprintResults: [snapshot.sprintResults[i]] });
        if (issue) return error(issue);
      }
    }
  } catch (e) { return error(e.message); }
  const history = await loadReports(state.reports.filter(r => r.period === period(snapshot.plan)));
  const latest = history.at(-1);
  const now = new Date();
  const current = content(snapshot, now);
  const matches = history.filter(r => r.planVersion === latest.planVersion && r.slot === slot(snapshot) &&
    current === content(r.snapshot, new Date(r.createdAt)));
  // Older versions may differ only by invisible whitespace. Never download a withdrawn copy.
  const duplicate = matches.findLast(r => !r.withdrawn);
  if (duplicate) return download(store, duplicate, true);
  if (expectedRevision !== undefined && expectedRevision !== state.revision) return stale();
  if (!matchesLedger(snapshot, ledger, developer)) return conflict("Check this developer’s restricted holiday usage.");
  const changedPlan = latest && !samePlan(latest.snapshot.plan, snapshot.plan);
  if (!latest || changedPlan) {
    const { value } = await store.read("scoring", raw => raw === null || validateConfig(raw));
    if (!same(snapshot.plan.config, reviveConfig(value ?? DEFAULT_CONFIG))) {
      return conflict("Shared settings changed. Reload and review the scoring basis.");
    }
  }
  const id = crypto.randomUUID();
  const work = new Map();
  for (const item of history) indexWork(work, item, item.snapshot);
  const index = indexWork(work, { id }, snapshot);
  const { workIds } = index;
  if (history.some(r => r.withdrawn && r.snapshot.scope === "sprint" && workIds.includes(r.workIds[0]))) {
    return conflict("This report reuses withdrawn sprint work. Review and correct the sprint data before saving. Changing feedback alone cannot restore it.");
  }
  if (matches.length) return conflict("This version was withdrawn. Review the saved reports and correct the evaluation before saving a new version.");
  const prior = history.findLast(r => r.slot === slot(snapshot));
  const previous = changedPlan ? latest : prior;
  if (previous && expectedRevision === undefined) {
    return Response.json({ conflict: true, revision: state.revision, previous });
  }
  if (previous && !reason) return explain();
  const version = (prior?.version ?? 0) + 1;
  const filename = data.filename.slice(0, -4) + "-v" + version + "-" + id.slice(0, 8) + ".pdf";
  const planVersion = (latest?.planVersion ?? 0) + Number(!latest || changedPlan);
  if (changedPlan) state.approved = state.approved.filter(id => !history.some(r => r.id === id));
  const bytes = new Uint8Array(binary.length);
  for (let i = 0; i < bytes.length; i++) bytes[i] = binary.charCodeAt(i);
  const sha256 = await fingerprint(new Blob([bytes]));
  const createdAt = now.toISOString();
  const chunks = Math.ceil(bytes.length / CHUNK);
  state.reports.push({ id, version, planVersion, createdAt, filename, sha256, chunks, ...index });
  if (previous) state.decisions.push({ action: "save", reportIds: [id], reason, createdAt });
  state.revision++;
  state.bytes += size({ snapshot, workIds });
  if (state.reports.length > 500 || state.bytes > 8 * DOCUMENT_LIMIT || size(state) > DOCUMENT_LIMIT / 2) {
    return error("Developer archive is full. Contact the administrator.", 413);
  }
  const records = { [key]: state, [snapshotKey(id)]: { snapshot, workIds } };
  if (verificationId !== undefined) {
    const qrKey = "qr:" + verificationId;
    if (await store.ctx.storage.get(qrKey) !== undefined) return conflict("Report ID already registered. Generate again.");
    records[qrKey] = sha256;
  }
  for (let i = 0; i < chunks; i++) records[chunkKey(id, i)] = bytes.slice(i * CHUNK, (i + 1) * CHUNK);
  if (!await store.report(sha256, records)) return error("Report signing failed.", 503);
  return Response.json({ id, filename, pdf, sha256, verificationId, verified: true, duplicate: false });
}

export async function archive(store, data, ledger) {
  const { action, developerId, developerRevision, reportIds, expectedRevision } = data ?? {};
  if (!["save", "history", "period", "download", "approve", "confirm", "withdraw"].includes(action)) return error("Choose an archive action.");
  const developer = (await readDevelopers(store)).find(d => d.id === developerId);
  if (!developer || developer.revision !== developerRevision) return conflict("Developer changed. Refresh and review.");
  const key = "archive:" + developerId;
  const { storage } = store.ctx;
  const state = await storage.get(key) ?? { revision: 0, bytes: 0, reports: [], approved: [], official: [], decisions: [] };
  const index = new Map(state.reports.map(r => [r.id, r]));
  const byId = id => index.get(id);
  const cache = new Map();
  async function loadReports(reports) {
    const missing = reports.filter(r => !cache.has(r.id));
    for (let i = 0; i < missing.length; i += 64) {
      const batch = missing.slice(i, i + 64);
      const entries = await storage.get(batch.map(r => snapshotKey(r.id)));
      for (const r of batch) {
        const record = entries.get(snapshotKey(r.id));
        if (!record?.snapshot) throw new Error("Archived snapshot missing.");
        cache.set(r.id, record);
      }
    }
    return reports.map(r => {
      const { snapshot, workIds } = cache.get(r.id);
      return { snapshot, workIds, ...r };
    });
  }
  // Repair legacy links in memory. The next successful write persists only the index.
  if (state.reports.some(r => !r.period)) {
    const reports = await loadReports(state.reports);
    const work = new Map();
    for (const r of reports) Object.assign(byId(r.id), indexWork(work, r, r.snapshot));
    for (const r of reports) {
      if (r.withdrawn && r.snapshot.scope === "sprint") withdraw(state, byId(r.id), "sprint");
    }
  }
  if (action === "download") return download(store, byId(data.reportId));
  if (action === "period") {
    const { quarterStart, quarterEnd } = data;
    if (!isISODate(quarterStart) || !isISODate(quarterEnd) || quarterEnd < quarterStart) return error("Check the evaluation dates.");
    if (expectedRevision !== undefined && expectedRevision !== state.revision) return stale();
    const reports = await loadReports(state.reports.filter(r => r.period === period(data)));
    return Response.json({ revision: state.revision, reports, qrRegistration: true });
  }
  if (action === "history") {
    const reports = await loadReports(state.reports);
    await loadReports(state.official.filter(o => o.resultId).map(o => ({ id: o.resultId })));
    const official = state.official.map(entry => {
      const { snapshot } = cache.get(entry.resultId ?? entry.reportIds[0]);
      const needsReview = entry.needsReview || !matchesLedger(snapshot, ledger, developer) || !same(snapshot.plan.intervals, developer.intervals);
      return { ...entry, snapshot, needsReview };
    });
    return Response.json({ ...state, reports, official });
  }
  if (data.reason !== undefined && (typeof data.reason !== "string" || data.reason.length > 256)) return explain();
  const reason = data.reason?.trim() ?? "";
  if (action === "save") return save(store, data, developer, ledger, key, state, loadReports, reason);
  if (expectedRevision !== state.revision) return stale();
  if (!Array.isArray(reportIds) || !reportIds.length || reportIds.length > state.reports.length ||
      (action !== "confirm" && reportIds.length !== 1) || new Set(reportIds).size !== reportIds.length) {
    return error("Choose each report once.");
  }
  const requested = reportIds.map(byId);
  if (requested.some(r => !r || r.withdrawn)) return withdrawn();
  const selected = await loadReports(requested);
  const [first] = selected;
  const decision = { action, reportIds, reason, createdAt: new Date().toISOString() };
  const changes = { [key]: state };
  if (action === "withdraw") {
    if (!reason) return explain();
    withdraw(state, requested[0], first.snapshot.scope);
  } else {
    if (selected.some(r => r.snapshot.developer.revision !== developer.revision)) {
      return conflict("The developer profile changed. Review and reissue the affected reports before approval.");
    }
    const inPeriod = r => r.period === first.period;
    const latest = state.reports.findLast(inPeriod);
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
    if (!matchesLedger(snapshot, ledger, developer)) return conflict("Review restricted holiday usage before approval.");
    if (action === "approve") {
      const old = approved.find(r => r.slot === first.slot);
      if (old && !reason) return explain();
      state.approved = state.approved.filter(id => id !== old?.id);
      state.approved.push(first.id);
      if (official && !official.reportIds.some(id => byId(id).workIds.includes(first.workIds[0]))) official.needsReview = true;
    } else {
      const { quarterStart, quarterEnd } = snapshot.plan;
      const candidates = state.official.filter(entry => {
        const [start, end] = byId(entry.reportIds[0]).period.split("/");
        return entry !== official && start <= quarterEnd && end >= quarterStart;
      });
      const others = await loadReports(candidates.map(o => ({ id: o.resultId ?? o.reportIds[0] })));
      const credited = new Set(snapshot.sprints.flatMap(s => s.days));
      if (others.some(r => r.snapshot.sprints.some(s => s.days.some(date => credited.has(date))))) {
        return conflict("Another official period credits the same working day.");
      }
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
