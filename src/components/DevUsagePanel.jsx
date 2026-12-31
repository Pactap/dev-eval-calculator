import { useState } from "react";
import { useConfig } from "../configStore.jsx";
import { useNotify } from "../notify.jsx";
import { formatDate } from "../utils.js";
import { normalizeEmpId, canonicalEmpId, isValidEmpId } from "../restrictedHolidays.js";
import { DeveloperPicker } from "./DeveloperDirectory.jsx";

/**
 * Manage each developer's restricted holiday (one per calendar year) directly in
 * the Admin console. Adds, edits and removals go through the config store's
 * claimRh / releaseRh, which are server-authoritative (Cloudflare Worker and Durable Object)
 * when a backend is configured, so the ledger stays consistent across machines.
 * This panel only renders when unlocked, so every write is passkey-protected.
 */
export function DevUsagePanel({ directory }) {
  const { config, configApiEnabled, rhLedger, rhUsage, claimRh, releaseRh, sessionActive } = useConfig();
  const notify = useNotify();
  const pool = [...(config.restrictedHolidayPool || [])].sort((a, b) => a.date.localeCompare(b.date));

  const [manualId, setManualId] = useState("");
  const [usageId, setUsageId] = useState(directory?.selected?.id);
  const selected = directory?.developers.find(d => d.id === usageId);
  const empId = directory ? selected?.empId || "" : manualId;
  const [selDate, setSelDate] = useState("");
  const [status, setStatus] = useState(null);
  function feedback(type, msg) {
    if (!sessionActive()) return;
    setStatus({ type, msg });
    if (type === "ok") notify.success(msg);
    else notify.error(msg);
  }
  const [busy, setBusy] = useState(false);
  const blocked = busy || directory?.disabled || directory?.loading || !!directory?.error;
  const people = new Map(directory?.developers.map(d => [normalizeEmpId(d.empId), d]));

  const rows = [];
  Object.keys(rhLedger || {}).forEach((devKey) => {
    const byYear = rhLedger[devKey] || {};
    Object.keys(byYear).forEach((year) => {
      const e = byYear[year] || {};
      const developer = normalizeEmpId(e.empId) === devKey ? people.get(devKey) : null;
      rows.push({ devKey, year, developer, empId: directory && !developer ? e.empId || devKey : canonicalEmpId(e.empId || devKey),
        date: e.date || "", name: e.name || e.label || "" });
    });
  });
  rows.sort((a, b) => (a.empId + a.year).localeCompare(b.empId + b.year));

  const optionLabel = (e) => `${e.label} · ${formatDate(e.date)} · ${e.date.slice(0, 4)}`;

  const add = async () => {
    if (blocked) return;
    const devKey = normalizeEmpId(empId);
    const canonId = canonicalEmpId(empId);
    if (!isValidEmpId(empId)) return feedback("err", "Use letters and digits, with optional spaces or hyphens, for the Employee ID.");
    const entry = pool.find((e) => e.date === selDate);
    if (!entry) return feedback("err", "Pick a declared restricted holiday.");
    const year = entry.date.slice(0, 4);
    // One per developer per calendar year — pre-check so a duplicate is blocked
    // consistently (the server also enforces this with a 409).
    const existing = rhUsage(devKey, year);
    if (existing) {
      return feedback("err", `${canonId} already has a ${year} restricted holiday (${existing.name || formatDate(existing.date)}). Edit or remove the existing row.`);
    }
    setStatus(null);
    setBusy(true);
    try {
      await claimRh(devKey, year, { date: entry.date, name: entry.label, empId: canonId }, undefined, selected);
      setManualId(""); setSelDate("");
      feedback("ok", `Recorded ${entry.label} for ${canonId}.`);
    } catch (e) {
      feedback("err", e.message);
    } finally { setBusy(false); }
  };

  const change = async (row, newDate) => {
    if (blocked || !newDate || newDate === row.date) return;
    const entry = pool.find((e) => e.date === newDate);
    if (!entry) return feedback("err", "Choose a holiday from the current calendar.");
    const newYear = entry.date.slice(0, 4);
    if (newYear !== row.year) {
      const clash = rhUsage(row.devKey, newYear);
      if (clash) {
        return feedback("err", `${row.empId} already has a ${newYear} restricted holiday (${clash.name || formatDate(clash.date)}). Remove it first.`);
      }
    }
    setStatus(null);
    setBusy(true);
    try {
      await claimRh(row.devKey, newYear, { date: entry.date, name: entry.label, empId: row.empId },
        { devKey: row.devKey, year: row.year, date: row.date }, row.developer);
      feedback("ok", `Updated the ${newYear} holiday for ${row.empId}.`);
    } catch (e) {
      feedback("err", `Could not update ${row.empId}. ${e.message}`);
    } finally { setBusy(false); }
  };

  const remove = async (row) => {
    if (blocked) return;
    setStatus(null);
    setBusy(true);
    try { await releaseRh(row.devKey, row.year, row.date); feedback("ok", `Cleared ${row.empId} (${row.year}).`); }
    catch (e) { feedback("err", e.message); }
    finally { setBusy(false); }
  };

  return (
    <section className="card dev-usage" aria-label="Developer restricted holidays">
      <div className="panel-heading">
        <div>
          <div className="eyebrow">Developer usage</div>
          <h2>Restricted Holidays Taken</h2>
        </div>
        <span className="panel-heading__meta">{rows.length} record{rows.length === 1 ? "" : "s"}</span>
      </div>

      <p className="dev-usage__desc">
        One restricted holiday per developer per calendar year. {configApiEnabled ? "Changes sync to the shared server." : "Changes are stored in this browser."}
        {pool.length === 0 && " Declare restricted holidays above before assigning them."}
      </p>

      <div className="dev-usage__add">
        {directory ? <DeveloperPicker {...directory} selected={selected} disabled={blocked} onHistory={null} onManage={null}
          onSelect={d => { setSelDate(""); setStatus(null); setUsageId(d.id); }} />
          : <input className="input" placeholder="Employee ID (e.g. ABS100)" value={manualId} disabled={blocked}
            onChange={(e) => setManualId(e.target.value)} aria-label="Employee ID" />}
        <select className="input" value={selDate} onChange={(e) => setSelDate(e.target.value)}
          disabled={blocked || !pool.length} aria-label="Restricted holiday">
          <option value="">{pool.length ? "Select restricted holiday" : "No restricted holidays declared"}</option>
          {pool.map((e) => <option key={e.date} value={e.date}>{optionLabel(e)}</option>)}
        </select>
        <button className="btn btn--sm btn--primary" onClick={add}
          disabled={blocked || !empId.trim() || !selDate || (directory && (!selected?.active || selected.pending))}>Add</button>
      </div>

      {busy && <div role="status">Saving holiday usage…</div>}
      {status && (
        <div className={status.type === "err" ? "settings-panel__error" : "settings-panel__desc"} role="status">
          {status.msg}
        </div>
      )}

      {rows.length ? (
        <div className="dev-usage__table-wrap">
          <table className="dev-usage__table">
            <thead>
              <tr><th>Employee ID</th><th>Year</th><th>Restricted holiday</th><th aria-label="Actions"></th></tr>
            </thead>
            <tbody>
              {rows.map((r) => (
                <tr key={`${r.devKey}-${r.year}`}>
                  <td className="mono">{r.empId}{directory && !r.developer && <div>Unlinked · Review required</div>}</td>
                  <td className="mono">{r.year}</td>
                  <td>
                    <select className="input dev-usage__row-select" aria-label={`Holiday for ${r.empId} in ${r.year}`} value={r.date}
                      disabled={blocked || (directory && (!r.developer?.active || r.developer.pending))} onChange={(e) => change(r, e.target.value)}>
                      {!pool.some((p) => p.date === r.date) && r.date && (
                        <option value={r.date}>{(r.name || "Holiday")} · {formatDate(r.date)}</option>
                      )}
                      {pool.map((e) => <option key={e.date} value={e.date}>{e.label} · {formatDate(e.date)}</option>)}
                    </select>
                  </td>
                  <td className="dev-usage__actions">
                    <button className="btn btn--xs btn--danger" disabled={blocked || (directory && !r.developer)} onClick={() => remove(r)}>Remove</button>
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      ) : (
        <div className="dev-usage__empty">No restricted holidays recorded yet. Add one above, or import in bulk.</div>
      )}
    </section>
  );
}
