import { useState, useRef } from "react";
import { useConfig } from "../configStore.jsx";
import { useNotify } from "../notify.jsx";
import { readImportText } from "../bulkIO.js";
import { downloadBlob } from "../utils.js";

const WEIGHT_KEYS = [
  { key: "ph", label: "Planned Hours" },
  { key: "cq", label: "Code Quality" },
  { key: "eff", label: "Efficiency" },
  { key: "ip", label: "Issue Persist" },
];

const BAND_GROUPS = [
  { key: "plannedHoursBands", label: "Planned Hours Bands" },
  { key: "efficiencyBands", label: "Efficiency Bands" },
  { key: "issuePersistBands", label: "Issue Persist Bands" },
];

const num = (v) => (v === "" ? 0 : parseFloat(v));
const percent = (weight) => Number((weight * 100).toFixed(8));

function fmtMax(v) {
  if (v === Infinity || v === null || v === undefined) return "";
  return v;
}

function parseMax(str) {
  if (str === "" || str === null) return Infinity;
  const n = parseFloat(str);
  return isNaN(n) ? Infinity : n;
}

// One editable table for a list of {label, ...} rows — shared by the code-quality
// grades and every band group (add/remove/reorder/inline-edit).
function ListEditor({ title, addLabel, items, columns, newItem, onChange }) {
  const patch = (i, key, val) => onChange(items.map((it, j) => (j === i ? { ...it, [key]: val } : it)));
  const remove = (i) => onChange(items.filter((_, j) => j !== i));
  const move = (i, dir) => {
    const j = i + dir;
    if (j < 0 || j >= items.length) return;
    const next = [...items];
    [next[i], next[j]] = [next[j], next[i]];
    onChange(next);
  };
  return (
    <div className="settings-panel__section">
      <h3>{title}</h3>
      <div className="settings-panel__table-wrap">
        <table className="settings-panel__table">
          <thead>
            <tr>
              {columns.map(c => <th key={c.key}>{c.head}</th>)}
              <th>Order</th>
              <th></th>
            </tr>
          </thead>
          <tbody>
            {items.map((it, i) => (
              <tr key={i}>
                {columns.map(c => (
                  <td key={c.key}>
                    {c.type === "checkbox" ? (
                      <input
                        type="checkbox"
                        aria-label={`${title} row ${i + 1} ${c.ariaLabel}`}
                        checked={Boolean(it[c.key])}
                        onChange={e => patch(i, c.key, e.target.checked)}
                      />
                    ) : (
                      <input
                        className="input"
                        aria-label={`${title} row ${i + 1} ${c.key}`}
                        type={c.type || "text"}
                        step={c.type === "number" ? "0.01" : undefined}
                        placeholder={c.placeholder}
                        value={c.format ? c.format(it[c.key]) : it[c.key]}
                        onChange={e => patch(i, c.key, c.parse ? c.parse(e.target.value) : e.target.value)}
                      />
                    )}
                  </td>
                ))}
                <td className="settings-panel__order-cell">
                  <button className="btn btn--xs" aria-label={`Move ${title} row ${i + 1} up`} disabled={i === 0} onClick={() => move(i, -1)}>↑</button>
                  <button className="btn btn--xs" aria-label={`Move ${title} row ${i + 1} down`} disabled={i === items.length - 1} onClick={() => move(i, 1)}>↓</button>
                </td>
                <td><button className="btn btn--xs btn--danger" aria-label={`Remove ${title} row ${i + 1}`} disabled={items.length <= 1} onClick={() => remove(i)}>×</button></td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>
      <button className="btn btn--sm" onClick={() => onChange([...items, newItem()])}>{addLabel}</button>
    </div>
  );
}

const mult = (v) => `${Number(v).toFixed(2)}×`;
// Prefer the authored label (what the editor shows); fall back to a derived range.
const fmtRange = (b) => b.label || (b.max === Infinity || b.max == null ? `${b.min}%+` : `${b.min}–${b.max}%`);

// Read-only display of the scoring rules — visible to everyone, no passkey.
function RulesView({ config, weightSumPct, weightsValid }) {
  return (
    <div className="rules-view">
      <div className="rules-view__block">
        <h3>Weights</h3>
        <div className="rules-view__weights">
          {WEIGHT_KEYS.map(w => (
            <div key={w.key} className="rules-view__weight">
              <span className="rules-view__weight-label">{w.label}</span>
              <span className="rules-view__weight-val">{percent(config.weights[w.key])}%</span>
            </div>
          ))}
          <div className={`rules-view__weight rules-view__weight--total${weightsValid ? "" : " rules-view__weight--bad"}`}>
            <span className="rules-view__weight-label">Total</span>
            <span className="rules-view__weight-val">{weightSumPct}%</span>
          </div>
        </div>
      </div>

      <div className="rules-view__block">
        <h3>Code Quality Grades</h3>
        <div className="rules-view__grades">
          {config.codeQualityOptions.map((o, i) => (
            <div key={i} className="rules-view__grade">
              <span>{o.label}</span>
              <span className="mono">{mult(o.multiplier)}</span>
            </div>
          ))}
        </div>
      </div>

      <div className="rules-view__bands">
        {BAND_GROUPS.map(group => (
          <div key={group.key} className="rules-view__block">
            <h3>{group.label}</h3>
            <table className="rules-view__table">
              <tbody>
                {config[group.key].map((b, i) => (
                  <tr key={i}>
                    <td className="mono">{fmtRange(b)}</td>
                    <td className="mono rules-view__mult">{mult(b.multiplier)}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        ))}
      </div>
    </div>
  );
}

// Auto-save status for the shared (server) config. Replaces the old manual publish.
const SYNC_LABELS = {
  idle: "Auto-saves to server",
  saving: "Saving…",
  invalid: "Correct the settings below to save",
  saved: "Saved to server",
  error: "Not synced — check the connection and reload after exporting edits",
  conflict: "Shared settings changed — export edits before reloading",
};
function SyncIndicator({ state }) {
  return (
    <span className={`sync-indicator sync-indicator--${state}`} role="status" aria-live="polite">
      {SYNC_LABELS[state] || SYNC_LABELS.idle}
    </span>
  );
}

// How a score is computed: pro-rata point allocation + the four parameter inputs
// that each map to a band multiplier. Symbolic (weights/base/capacity are shown as
// terms) so it stays correct as the configurable values change.
const FORMULA_GROUPS = [
  { caption: "Point allocation", rows: [
    ["Daily rate", "base score ÷ productive days in quarter"],
    ["Sprint base points", "daily rate × in-quarter productive sprint days"],
    ["Allotted hours", "daily capacity × full sprint productive days"],
  ] },
  { caption: "Score", rows: [
    ["Achieved (per parameter)", "sprint base points × weight × band multiplier"],
    ["Sprint total", "Σ achieved over the four parameters"],
  ] },
  { caption: "Parameter inputs → band multiplier (in this Sprint)", rows: [
    ["Planned Hours", "(Completed + Collaboration hours) ÷ Allotted hours × 100, capped at 100"],
    ["Code Quality", "team-lead grade → multiplier"],
    ["Efficiency", "Tickets Marked Closed (by Developer) ÷ Tickets Assigned × 100"],
    ["Issue Persistence", "Tickets Reopened (by QA/PM) ÷ Tickets Marked Closed × 100"],
  ] },
];
function FormulaView() {
  return (
    <div className="formula-view">
      <h3>Evaluation Formula</h3>
      {FORMULA_GROUPS.map(g => (
        <div key={g.caption} className="formula-view__group">
          <div className="formula-view__caption">{g.caption}</div>
          <dl className="formula-view__list">
            {g.rows.map(([term, def]) => (
              <div key={term} className="formula-view__row">
                <dt>{term}</dt>
                <dd className="mono">{def}</dd>
              </div>
            ))}
          </dl>
        </div>
      ))}
    </div>
  );
}

export function SettingsPanel() {
  const { config, updateWeights, updateKey, reset, exportJson, importJson, configApiEnabled, configSync, configIssue, retryConfig, unlocked } = useConfig();
  const notify = useNotify();
  const [open, setOpen] = useState(true);
  const [fileError, setFileError] = useState("");
  const [reading, setReading] = useState(false);
  const fileInputRef = useRef(null);

  // Sum over the canonical keys (not Object.values) so a missing key is caught
  // rather than silently excluded from the total.
  const weightSum = WEIGHT_KEYS.reduce((a, w) => a + (Number(config.weights[w.key]) || 0), 0);
  const weightSumPct = percent(weightSum);
  const weightsValid = Math.abs(weightSum - 1) <= 1e-9 && WEIGHT_KEYS.every(w => config.weights[w.key] >= 0);

  const setWeight = (k, v) => {
    const n = parseFloat(v);
    updateWeights({ [k]: isNaN(n) ? 0 : n / 100 });
  };

  const fileFailure = message => {
    setFileError(message);
    notify.error(message);
  };

  const doExport = () => {
    setFileError("");
    try {
      const blob = new Blob([exportJson()], { type: "application/json" });
      downloadBlob(blob, `dev-eval-config-${new Date().toISOString().slice(0, 10)}.json`);
      notify.success("Settings download started.");
    } catch (err) {
      fileFailure("Export failed: " + err.message);
    }
  };

  const doImport = async (e) => {
    const file = e.target.files?.[0];
    if (!file || reading) return;
    e.target.value = "";
    setReading(true);
    setFileError("");
    try {
      const text = await readImportText(file);
      if (!fileInputRef.current) return;
      importJson(text, next => window.confirm("Replace scoring rules and holiday calendars for all years?\n\n" +
        `Company holidays: ${config.holidays.length} → ${next.holidays.length}\n` +
        `Restricted holidays: ${config.restrictedHolidayPool.length} → ${next.restrictedHolidayPool.length}\n\n` +
        "Missing settings will revert to defaults. Download a backup first if you need the current settings."));
    } catch (err) {
      if (fileInputRef.current) fileFailure("Import failed: " + err.message);
    } finally { setReading(false); }
  };

  const doReset = () => {
    if (window.confirm("Reset all scoring rules to defaults? This clears your customizations.")) {
      setFileError("");
      reset();
    }
  };

  return (
    <section className="card settings-panel" aria-label="Scoring rules">
      <div className="settings-panel__header">
        <div>
          <div className="eyebrow">Scoring rules</div>
          <h2>Evaluation Parameters</h2>
          <p className="settings-panel__desc">
            Weights: PH {percent(config.weights.ph)}% ·
            CQ {percent(config.weights.cq)}% ·
            EF {percent(config.weights.eff)}% ·
            IP {percent(config.weights.ip)}%
            {!weightsValid && <span className="settings-panel__warn"> (check weights)</span>}
          </p>
        </div>
        <div className="settings-panel__actions">
          <button className="btn btn--sm" onClick={() => setOpen(o => !o)}>
            {open ? "Hide" : "View rules"}
          </button>
        </div>
      </div>

      {open && (
        <div className="settings-panel__body">
          {unlocked ? (
            <div className="settings-panel__toolbar">
              <button className="btn btn--sm" onClick={doExport}>Export JSON</button>
              <button className="btn btn--sm" disabled={reading} onClick={() => fileInputRef.current?.click()}>{reading ? "Reading…" : "Import JSON"}</button>
              <input ref={fileInputRef} type="file" accept=".json,application/json" style={{ display: "none" }} onChange={doImport} />
              <button className="btn btn--sm btn--danger" disabled={reading} onClick={doReset}>Reset defaults</button>
              {configApiEnabled && <SyncIndicator state={configSync} />}
              {retryConfig && <button className="btn btn--sm" onClick={retryConfig}>Retry save</button>}
            </div>
          ) : (
            <p className="settings-panel__desc" style={{ margin: 0 }}>Read-only · unlock in the Administration header to edit.</p>
          )}

          {unlocked && configApiEnabled && (
            <p className="settings-panel__desc" style={{ margin: 0 }}>
              Edits save automatically and are public. Keep employee details out of settings.
            </p>
          )}
          {fileError && <div className="settings-panel__error" role="alert">{fileError}</div>}
          {configIssue && <div className="settings-panel__error" role="status">{configIssue}</div>}

          <FormulaView />

          {unlocked ? (
            <>
              <div className="settings-panel__section">
                <h3>Weights (Must Sum to 100%)</h3>
                <div className="settings-panel__weights">
                  {WEIGHT_KEYS.map(w => (
                    <label key={w.key} className="settings-panel__weight-field">
                      <span className="label">{w.label}</span>
                      <input type="number" min="0" max="100" step="any"
                        value={percent(config.weights[w.key])}
                        onChange={e => setWeight(w.key, e.target.value)}
                        className="input" />
                      <span className="settings-panel__unit">%</span>
                    </label>
                  ))}
                  <div className={`settings-panel__sum${weightsValid ? " settings-panel__sum--ok" : " settings-panel__sum--bad"}`}>
                    Sum: {weightSumPct}%
                  </div>
                </div>
              </div>

              <ListEditor
                title="Code Quality Grades" addLabel="+ Add grade"
                items={config.codeQualityOptions}
                onChange={items => updateKey("codeQualityOptions", items)}
                newItem={() => ({ label: "New grade", multiplier: 1.0 })}
                columns={[
                  { key: "label", head: "Label" },
                  { key: "multiplier", head: "Multiplier", type: "number", parse: num },
                ]}
              />

              {BAND_GROUPS.map(group => (
                <ListEditor
                  key={group.key}
                  title={group.label} addLabel="+ Add band"
                  items={config[group.key]}
                  onChange={items => updateKey(group.key, items)}
                  newItem={() => ({ label: "New band", min: 0, max: 0, multiplier: 1.0 })}
                  columns={[
                    { key: "label", head: "Label" },
                    { key: "min", head: <>Min % <span className="settings-panel__hint">(above)</span></>, type: "number", parse: num },
                    { key: "max", head: <>Max % <span className="settings-panel__hint">(up to; blank = ∞)</span></>, type: "number", parse: parseMax, format: fmtMax, placeholder: "∞" },
                    { key: "exclusiveMax", head: <>Below max <span className="settings-panel__hint">(Max goes to the band above)</span></>, type: "checkbox", ariaLabel: "Band stops below its Max" },
                    { key: "multiplier", head: "Multiplier", type: "number", parse: num },
                  ]}
                />
              ))}
            </>
          ) : (
            <RulesView config={config} weightSumPct={weightSumPct} weightsValid={weightsValid} />
          )}
        </div>
      )}
    </section>
  );
}
