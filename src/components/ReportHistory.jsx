import { useEffect, useLayoutEffect, useMemo, useRef, useState } from "react";
import { useConfig } from "../configStore.jsx";
import { useNotify } from "../notify.jsx";
import { validateHistory } from "../history.js";
import { approvalError, assembleSnapshots } from "../lifecycle.js";
import { sprintCoverage, sprintDigits, sprintLabel } from "../utils.js";
import { HistoryTrends } from "./HistoryTrends.jsx";
import "./ReportHistory.css";

const types = { full: "Full", progress: "Progress", sprint: "Sprint" };
const issued = new Intl.DateTimeFormat("en-IN", { dateStyle: "medium", timeStyle: "medium", timeZone: "Asia/Kolkata" });
const stamp = time => issued.format(new Date(time)) + " IST";
const period = ({ plan }) => plan.quarterStart + " – " + plan.quarterEnd;
const version = r => (r.snapshot.scope === "sprint" ? "Sprint " + sprintDigits(r.snapshot.sprints[0].number) :
  types[r.snapshot.scope]) + " v" + r.version;
const points = (earned, base) => base > 0 ? earned.toFixed(2) + " / " + base.toFixed(2) : "No allocation";
const source = report => ({ snapshot: report.snapshot, reportIds: [report.id] });
const observed = value => value === "" ? "—" : value;

function groupPeriods(history) {
  const groups = new Map();
  for (const report of history.reports) {
    const key = period(report.snapshot);
    if (!groups.has(key)) groups.set(key, {
      official: history.official.find(o => period(o.snapshot) === key),
      approved: [], planVersion: 0,
    });
    const group = groups.get(key);
    if (report.planVersion >= group.planVersion) {
      group.planVersion = report.planVersion;
      group.plan = report.snapshot.plan;
    }
    if (history.approved.includes(report.id) && !report.withdrawn) group.approved.push(report);
  }
  for (const group of groups.values()) {
    if (!group.approved.length) continue;
    const { approved, plan } = group;
    approved.sort((a, b) => a.snapshot.sprints[0].startDate.localeCompare(b.snapshot.sprints[0].startDate));
    const slots = new Set(approved.map(r => r.snapshot.sprints[0].slotKey));
    group.missing = plan.slots.filter(s => !s.exclusionReason && !slots.has(s.slotKey));
    try {
      const snapshot = assembleSnapshots(approved.map(r => r.snapshot), group.missing.length ? "progress" : "full");
      group.set = { reportIds: approved.map(r => r.id), snapshot };
      group.error = !group.missing.length && approvalError(snapshot);
    } catch (error) {
      group.error = error.message;
    }
  }
  return groups;
}

function Evidence({ item, reports }) {
  const { developer, plan, summary, sprints, sprintResults, feedback } = item.snapshot;
  return <article>
    <h3>{item.label}</h3>
    <strong>{developer.firstName} {developer.lastName} · {developer.empId}</strong>
    <div>{developer.designation} · {plan.quarterLabel} · {period(item.snapshot)}</div>
    <div>{summary.tw} counted days · {points(summary.ta, summary.tb)} points · {plan.dailyCapacity} h/day</div>
    {item.reportIds.map(id => {
      const report = reports.get(id);
      return <details key={id}>
        <summary>{version(report)} · Plan {report.planVersion} · {stamp(report.createdAt)}</summary>
        <div>{report.filename} · {id}</div>
        <div>SHA-256 · {report.sha256}</div>
        <div>Work revisions · {report.workIds.join(", ")}</div>
        {item.reportIds.length > 1 && report.snapshot.feedback.observations && <div>Observations · {report.snapshot.feedback.observations}</div>}
        {item.reportIds.length > 1 && report.snapshot.feedback.goals && <div>Goals · {report.snapshot.feedback.goals}</div>}
      </details>;
    })}
    {item.reportIds.length === 1 && feedback.observations && <div>Observations · {feedback.observations}</div>}
    {item.reportIds.length === 1 && feedback.goals && <div>Goals · {feedback.goals}</div>}
    {sprints.map((s, index) => {
      const result = sprintResults[index];
      return <div className="history__sprint" key={s.slotKey}>
        <strong>{sprintLabel(s)} · {points(result.total, result.bp)} points</strong>
        <div>{s.startDate} – {s.endDate} · {s.locked ? "Locked" : "Open"}{s.zeroConfirmed && " · Zero confirmed"}</div>
        <div>Hours · {observed(s.completedHours)} completed, {observed(s.collaborationHours)} collaboration</div>
        <div>Tickets · {observed(s.assignedTickets)} assigned, {observed(s.closedTickets)} closed, {observed(s.reopenedTickets)} reopened</div>
        <div>Code quality · {s.codeQuality}{s.restrictedHoliday && " · Restricted holiday " + s.restrictedHoliday}</div>
        <details><summary>{s.days.length} counted days</summary>{s.days.join(", ") || s.exclusionReason}</details>
      </div>;
    })}
    {plan.slots.filter(s => s.exclusionReason).map(s => <div key={s.slotKey}>{sprintLabel(s)} · {s.exclusionReason}</div>)}
  </article>;
}

const tabs = [
  ["reports", "Reports"],
  ["decisions", "Decision history"],
  ["performance", "Official performance"],
];

function HistoryTabs({ active, onChange }) {
  function navigate(event) {
    const i = tabs.findIndex(([id]) => id === active);
    const next = {
      ArrowRight: (i + 1) % tabs.length, ArrowLeft: (i + tabs.length - 1) % tabs.length,
      Home: 0, End: tabs.length - 1,
    }[event.key];
    if (next === undefined) return;
    event.preventDefault();
    onChange(tabs[next][0]);
    event.currentTarget.children[next].focus();
  }

  return <div className="history__tabs" role="tablist" aria-label="Report history" onKeyDown={navigate}>
    {tabs.map(([id, label]) => <button key={id} type="button" role="tab" id={"history-tab-" + id}
      aria-controls={"history-panel-" + id} aria-selected={active === id} tabIndex={active === id ? 0 : -1}
      className={"view-tabs__btn" + (active === id ? " view-tabs__btn--active" : "")}
      onClick={() => onChange(id)}>{label}</button>)}
  </div>;
}

function Archive({ tab, history, developer, busy, onResume, onDownload, onSave, onRefresh }) {
  const [review, onReview] = useState(null);
  const [filter, setFilter] = useState("");
  const [type, setType] = useState("");
  const [selected, setSelected] = useState([]);
  const groups = useMemo(() => groupPeriods(history), [history]);
  const reports = useMemo(() => new Map(history.reports.map(r => [r.id, r])), [history]);
  const rows = history.reports.filter(r => (!filter || period(r.snapshot) === filter) && (!type || r.snapshot.scope === type))
    .sort((a, b) => b.createdAt.localeCompare(a.createdAt) || b.version - a.version);
  const canResume = developer.active && !developer.pending;

  function view(id) {
    const report = reports.get(id);
    if (report && !report.withdrawn) onReview({ title: "Report details", items: [source(report)] });
  }

  function approve(report, group) {
    const slot = report.snapshot.sprints[0].slotKey;
    const prior = group.approved.find(r => r.snapshot.sprints[0].slotKey === slot);
    const items = prior ? [{ ...source(prior), label: "Current sprint" }] : [];
    const changed = group.official && !group.official.reportIds.some(id => reports.get(id).workIds.includes(report.workIds[0]));
    if (changed && !prior) items.push({ ...group.official, label: "Current official result" });
    items.push({ ...source(report), label: "Proposed sprint" });
    onReview({ title: "Approve sprint", action: "approve", items,
      message: changed ? "This work differs from the official result. Approval flags that result for review without replacing it." :
        "This selects one sprint revision. Confirm the complete set separately to update the official result." });
  }

  function confirmResult(candidate, group, report) {
    const items = [];
    if (group.official) items.push({ ...group.official, label: "Current official result" });
    const conflicts = report && group.approved.filter(r => !report.workIds.includes(r.workIds[0]));
    if (conflicts?.length) {
      if (group.set) items.push({ ...group.set, label: "Approved sprints" });
      else conflicts.forEach(r => items.push({ ...source(r), label: version(r) }));
    }
    items.push({ ...candidate, label: "Proposed result" });
    onReview({ title: report ? "Confirm full report" : "Confirm sprint set", action: "confirm", items,
      message: "This becomes the only official result for the period." + (conflicts?.length
        ? " Work differs from approved sprints " + conflicts.map(r => sprintDigits(r.snapshot.sprints[0].number)).join(", ") + ". Explain why this report should take precedence." : "") });
  }

  function withdraw(report) {
    const affected = report.snapshot.scope === "sprint" ? history.reports.filter(r =>
      !r.withdrawn && r.id !== report.id && r.workIds.includes(report.workIds[0])) : [];
    onReview({ title: "Withdraw report", action: "withdraw", items: [source(report)],
      message: "Withdrawal permanently blocks archive downloads and removes affected approvals and official results from trends. " +
        "No earlier version replaces them automatically. Existing copies still verify as issued. Your reason stays in Decision history." +
        (report.snapshot.scope === "sprint" ? " Reports using this sprint’s work are also withdrawn. Correct the sprint data before reissuing. Changing feedback alone won’t restore it." : "") +
        (affected.length ? " Also withdrawn · " + affected.map(r => version(r) + " · " + stamp(r.createdAt)).join(", ") : "") });
  }

  return <>
    <div role="tabpanel" id="history-panel-reports" aria-labelledby="history-tab-reports"
      className="history__reports" hidden={tab !== "reports"}>
      <div className="history__actions">
        <label><span className="label">Period</span>
          <select className="input" disabled={busy} value={filter} onChange={e => { setFilter(e.target.value); setSelected([]); }}>
            <option value="">All periods</option>
            {[...groups].map(([key, group]) => <option key={key} value={key}>{group.plan.quarterLabel} · {key}</option>)}
          </select>
        </label>
        <label><span className="label">Report type</span>
          <select className="input" disabled={busy} value={type} onChange={e => { setType(e.target.value); setSelected([]); }}>
            <option value="">All types</option>
            {Object.entries(types).map(([value, label]) => <option key={value} value={value}>{label}</option>)}
          </select>
        </label>
        <button className="btn" disabled={busy || selected.length !== 2} onClick={() => onReview({
          title: "Compare versions", items: selected.map((r, i) => ({ ...source(r), label: "Report " + (i + 1) })),
        })}>Compare versions</button>
        <span role="status">{rows.length} of {history.reports.length} reports · {selected.length} of 2 selected</span>
      </div>
      {(!type || type === "sprint") && [...groups].map(([key, group]) => {
        if (!group.approved.length || (filter && filter !== key)) return null;
        const { approved, missing, set, error, official } = group;
        const confirmed = set && official?.reportIds.length === set.reportIds.length &&
          set.reportIds.every(id => official.reportIds.includes(id));
        return <div key={key} className="history__set">
          <div><strong>{group.plan.quarterLabel} · {key}</strong>
            <div>{approved.length} of {approved.length + missing.length} required sprints approved
              {missing.length ? " · Missing " + missing.map(s => sprintDigits(s.number)).join(", ") :
                confirmed ? " · Official" : !error && " · Ready for period review"}</div>
            {error && <div>{error}</div>}
          </div>
          {set && canResume && <button className="btn" disabled={busy} onClick={() => onResume(set.snapshot)}>Resume approved sprints</button>}
          {set && !error && !missing.length && !confirmed && <button className="btn btn--primary" disabled={busy}
            onClick={() => confirmResult(set, group)}>Confirm sprint set</button>}
        </div>;
      })}
      {rows.length > 0 && <div className="history__list" role="region" tabIndex={0} aria-label="Archived reports">
        <table className="settings-panel__table" aria-label="Saved versions">
          <thead><tr><th>Compare</th><th>Report</th><th>Issued in India</th><th>Status</th><th>Actions</th></tr></thead>
          <tbody>{rows.map(r => {
            const { scope, sprints, plan, summary } = r.snapshot;
            const group = groups.get(period(r.snapshot));
            const official = group.official?.reportIds.includes(r.id);
            const approved = history.approved.includes(r.id);
            const superseded = !official && !approved && history.decisions.some(d =>
              (d.action === "approve" || d.action === "confirm") && d.reportIds.includes(r.id));
            const blocked = r.planVersion !== group.planVersion ? "Previous plan" : scope !== "progress" && approvalError(r.snapshot);
            const checked = selected.includes(r);
            return <tr key={r.id}>
              <td>{!r.withdrawn && <input type="checkbox" aria-label={"Compare " + version(r) + " · " + period(r.snapshot) + " · " + stamp(r.createdAt)}
                checked={checked} disabled={busy || (!checked && selected.length === 2)}
                onChange={() => setSelected(checked ? selected.filter(x => x !== r) : [...selected, r])} />}</td>
              <th scope="row"><strong>{version(r)} · {plan.quarterLabel}</strong>
                <div>{period(r.snapshot)}</div>
                {!r.withdrawn && scope !== "sprint" && <div>Sprints · {sprintCoverage(sprints)}</div>}
              </th>
              <td>{stamp(r.createdAt)}{!r.withdrawn && <div>{points(summary.ta, summary.tb)} points</div>}</td>
              <td>{r.withdrawn ? "Withdrawn" : <>
                {official && <strong className="positive">Official{group.official.needsReview && " · Needs review"}</strong>}
                {approved && <div>Approved sprint</div>}
                {!approved && !official && (superseded ? "Superseded" : scope === "progress" ? "Provisional" : blocked ? "Draft" : "Awaiting review")}
                {blocked && <div>{blocked}</div>}
              </>}</td>
              <td>{!r.withdrawn && <div className="history__actions" role="group" aria-label={version(r) + " · " + period(r.snapshot)}>
                <button className="btn btn--sm" disabled={busy} onClick={() => view(r.id)}>View details</button>
                <button className="btn btn--sm" disabled={busy} onClick={() => onDownload(r)}>Download PDF</button>
                {canResume && <button className="btn btn--sm" disabled={busy} onClick={() => onResume(r.snapshot)}>Resume</button>}
                {!blocked && scope === "sprint" && !approved && <button className="btn btn--sm btn--primary" disabled={busy}
                  onClick={() => approve(r, group)}>Approve sprint</button>}
                {!blocked && scope === "full" && !official && <button className="btn btn--sm btn--primary" disabled={busy}
                  onClick={() => confirmResult(source(r), group, r)}>Confirm full report</button>}
                <button className="btn btn--sm btn--danger" disabled={busy} onClick={() => withdraw(r)}>Withdraw</button>
              </div>}</td>
            </tr>;
          })}</tbody>
        </table>
      </div>}
      {!rows.length && <p role="status">No reports match these filters.</p>}
    </div>
    <div role="tabpanel" id="history-panel-decisions" aria-labelledby="history-tab-decisions"
      hidden={tab !== "decisions"} tabIndex={0}>
      {!history.decisions.length && <p>No decisions recorded yet.</p>}
      <ol className="history__decisions">{[...history.decisions].reverse().map((d, i) => <li key={i}>
        <div className="history__decision">
          <strong>{{ save: "Version saved", confirm: "Result confirmed", approve: "Sprint approved", withdraw: "Report withdrawn" }[d.action] ?? d.action}</strong>
          <time dateTime={d.createdAt}>{stamp(d.createdAt)}</time>
        </div>
        {d.reportIds.map(id => {
          const r = reports.get(id);
          return <div key={id}>{r ? version(r) + " · " + period(r.snapshot) : id}</div>;
        })}
        {d.reason && <p>{d.reason}</p>}
        <details><summary>Archive record IDs</summary>{d.reportIds.map(id => <div key={id}>{id}</div>)}</details>
      </li>)}</ol>
    </div>
    <div role="tabpanel" id="history-panel-performance" aria-labelledby="history-tab-performance"
      hidden={tab !== "performance"} tabIndex={0}>
      <HistoryTrends history={history} onView={view} />
    </div>
    {review && <Review review={review} reports={reports} busy={busy} onClose={() => onReview(null)} onSave={onSave} onRefresh={onRefresh} />}
  </>;
}

function Review({ review, reports, busy, onClose, onSave, onRefresh }) {
  const dialog = useRef(null);
  const [error, setError] = useState("");
  const close = error ? onRefresh : onClose;
  const { title, action, items, message } = review;
  const required = action === "withdraw" || items.length > 1;
  useLayoutEffect(() => {
    const node = dialog.current;
    node.showModal();
    return () => node.close();
  }, []);
  return <dialog className="card history__review" ref={dialog} aria-labelledby="history-review-title"
    aria-describedby={message ? "history-review-message" : undefined}
    onCancel={e => { e.preventDefault(); if (!busy) close(); }}>
    <form autoComplete="off" onSubmit={async e => {
      e.preventDefault();
      if (busy || error) return;
      if (action) setError(await onSave(action, items.at(-1).reportIds, new FormData(e.currentTarget).get("reason").trim()));
      else onClose();
    }}>
      <h2 id="history-review-title">{title}</h2>
      {message && <p id="history-review-message" role={action === "withdraw" ? "alert" : undefined}>{message}</p>}
      <div className="history__comparison">
        {items.map(item => <Evidence key={item.label} item={item} reports={reports} />)}
      </div>
      {action && <label><span className="label">Reason</span>
        <input name="reason" className="input" required={required} readOnly={busy || !!error} maxLength={256}
          pattern={required ? ".*\\S.*" : undefined} placeholder={required ? "Explain this change" : "Optional"} />
      </label>}
      <div className="history__actions">
        {error && <p role="alert">{error}</p>}
        {action && !error && <button disabled={busy} className={"btn " + (action === "withdraw" ? "btn--danger" : "btn--primary")}>
          {busy ? "Saving…" : "Confirm decision"}
        </button>}
        <button type="button" className="btn" disabled={busy} onClick={close}>{error ? "Refresh history" : action ? "Cancel" : "Close"}</button>
      </div>
    </form>
  </dialog>;
}

export function ReportHistory({ developer, onResume, onDownload, onClose }) {
  const { adminRequest, sessionActive } = useConfig();
  const notify = useNotify();
  const [history, setHistory] = useState(null);
  const [tab, setTab] = useState("reports");
  const [reload, setReload] = useState(0);
  const [error, setError] = useState("");
  const [busy, setBusy] = useState(false);
  const { id: developerId, revision: developerRevision } = developer;
  const loading = !history && !error;
  const refresh = () => setReload(n => n + 1);

  useEffect(() => {
    let active = true;
    setHistory(null);
    setError("");
    adminRequest("/archive", { action: "history", developerId, developerRevision })
      .then(result => { if (active) setHistory(validateHistory(result, developerId)); })
      .catch(e => {
        if (!active) return;
        setError(e.message);
        notify.error("Could not load report history. Refresh the archive to retry.");
      });
    return () => { active = false; };
  }, [adminRequest, developerId, developerRevision, reload, notify]);

  async function save(action, reportIds, reason) {
    if (busy) return;
    setBusy(true);
    try {
      const result = await adminRequest("/archive", { action, developerId, developerRevision, reportIds, reason,
        expectedRevision: history.revision });
      if (!sessionActive()) return;
      if (result.ok !== true) throw new Error("The archive did not confirm your decision.");
      notify.success({ approve: "Sprint approved.", confirm: "Official result confirmed.", withdraw: "Report withdrawn." }[action]);
      refresh();
    } catch (e) {
      if (!sessionActive()) return;
      notify.warning("Archive decision unconfirmed. Review the latest history before retrying.");
      return e.message + " Copy your reason before refreshing. Review the latest decisions before retrying.";
    } finally { setBusy(false); }
  }

  async function download(report) {
    if (busy) return;
    setError("");
    setBusy(true);
    try {
      await onDownload(report);
      if (sessionActive()) notify.success("Verified PDF download started.");
    } catch (e) {
      if (!sessionActive()) return;
      setError(e.message);
      notify.error("Could not download the archived PDF. Review the error in report history.");
    }
    finally { setBusy(false); }
  }

  return <section className="card history" aria-label="Private reports">
    <div className="panel-heading">
      <div><div className="eyebrow">Private archive</div><h2>Report history</h2>
        <strong>{developer.firstName} {developer.lastName} · {developer.empId} · {developer.designation}</strong>
      </div>
      <div className="history__actions">
        <button className="btn" disabled={busy || loading} onClick={refresh}>Refresh</button>
        <button className="btn" disabled={busy} onClick={onClose}>Close history</button>
      </div>
    </div>
    {loading && <div role="status">Loading history…</div>}
    {error && <div role="alert" className="settings-panel__error">{error}</div>}
    {history && (!history.reports.length ? <div role="status">No reports yet for this developer.</div> :
      <>
        <HistoryTabs active={tab} onChange={setTab} />
        <Archive tab={tab} history={history} developer={developer} onSave={save} onRefresh={refresh}
          onResume={onResume} onDownload={download} busy={busy} />
      </>)}
  </section>;
}
