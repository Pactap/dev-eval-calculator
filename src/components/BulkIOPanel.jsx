import { useState, useRef } from "react";
import { useConfig } from "../configStore.jsx";
import { configProblem } from "../configValidation.js";
import { useNotify } from "../notify.jsx";
import { downloadBlob } from "../utils.js";
import {
  exportCompanyHolidays, importCompanyHolidays,
  exportRestrictedPool, importRestrictedPool,
  exportDeveloperUsage, importDeveloperUsage,
  sampleCompanyHolidays, sampleRestrictedHolidays, sampleDeveloperUsage,
  readImportText,
} from "../bulkIO.js";

function download(obj, filename) {
  const blob = new Blob([JSON.stringify(obj, null, 2)], { type: "application/json" });
  downloadBlob(blob, filename);
}

function usageCount(ledger) {
  return Object.values(ledger).reduce((n, years) => n + Object.keys(years).length, 0);
}

function IoRow({ title, desc, count, unlocked, onExport, onSample, onImport, busy, setBusy, setError }) {
  const notify = useNotify();
  const { sessionActive } = useConfig();
  const fileRef = useRef(null);
  function fail(message) {
    setError(title + " — " + message);
    notify.error(title + " — " + message);
  }
  function startDownload(action) {
    setError("");
    try {
      action();
      notify.success(title + (action === onSample ? " sample download started." : " download started."));
    } catch (err) { fail(err.message); }
  }
  function confirmReplace(next) {
    return window.confirm(`Replace ${title} for all years?\n\nCurrent records: ${count}\nIncoming records: ${next}\n\n` +
      (next ? "Records missing from this file will be removed." : "This will clear the entire list."));
  }
  const handleFile = async (e) => {
    const file = e.target.files?.[0];
    if (!file || busy) return;
    e.target.value = "";
    setError("");
    setBusy(title);
    try {
      const text = await readImportText(file);
      if (!fileRef.current) return;
      const json = JSON.parse(text);
      await onImport(json, confirmReplace);
    } catch (err) {
      if (sessionActive()) fail(err instanceof SyntaxError ? "Invalid JSON. Check the file against the sample." : err.message);
    } finally { setBusy(""); }
  };
  return (
    <div className="bulk-io__row">
      <div className="bulk-io__row-info">
        <div className="bulk-io__row-title">{title} <span className="bulk-io__row-count">{count}</span></div>
        <div className="bulk-io__row-desc">{desc}</div>
      </div>
      <div className="bulk-io__row-actions">
        <button className="btn btn--sm btn--ghost" disabled={!!busy} onClick={() => startDownload(onSample)}>Sample</button>
        <button className="btn btn--sm" disabled={!!busy} onClick={() => startDownload(onExport)}>Download</button>
        {unlocked && (
          <>
            <button className="btn btn--sm btn--primary" disabled={!!busy} onClick={() => fileRef.current?.click()}>
              {busy === title ? "Importing…" : "Upload"}
            </button>
            <input ref={fileRef} type="file" accept=".json,application/json" style={{ display: "none" }} onChange={handleFile} />
          </>
        )}
      </div>
    </div>
  );
}

// Calendar downloads are public. Usage exports and all replacements require Admin access.
export function BulkIOPanel() {
  const { config, updateKey, unlocked, rhLedger, replaceRhLedger, sessionActive, configIssue, retryConfig } = useConfig();
  const notify = useNotify();
  const holidays = config.holidays || [];
  const holidayNames = config.holidayNames || {};
  const pool = config.restrictedHolidayPool || [];
  const [error, setError] = useState("");
  const [busy, setBusy] = useState("");
  const rowProps = { unlocked, busy, setBusy, setError };

  return (
    <section className="card bulk-io" aria-label="Bulk import and export">
      <div className="panel-heading">
        <div>
          <div className="eyebrow">Bulk data</div>
          <h2>Import &amp; Export</h2>
        </div>
      </div>
      <p className="bulk-io__note">
        Download a backup before uploading. Each JSON file <strong>replaces the selected list for all years</strong>.
        Use a sample for the accepted format. The maximum file size is 8 MiB.
      </p>
      {configIssue && <div className="settings-panel__error" role="status">{configIssue} <a href="#admin/scoring">Review settings</a></div>}
      {retryConfig && <button className="btn btn--sm" onClick={retryConfig}>Retry save</button>}

      <div className="bulk-io__rows">
        <IoRow
          title="Company Holidays" count={holidays.length} {...rowProps}
          desc="Dates excluded from productive days for everyone (name optional)."
          onSample={() => download(sampleCompanyHolidays(), "company-holidays-sample.json")}
          onExport={() => download(exportCompanyHolidays(holidays, holidayNames), "company-holidays.json")}
          onImport={(json, replace) => {
            const { holidays: h, holidayNames: n } = importCompanyHolidays(json);
            const issue = configProblem({ ...config, holidays: h });
            if (issue) throw new Error(issue);
            if (!replace(h.length)) return;
            updateKey("holidays", h); updateKey("holidayNames", n);
          }}
        />
        <IoRow
          title="Restricted Holidays" count={pool.length} {...rowProps}
          desc="Named optional holidays each developer may avail one of per year (same day open to all)."
          onSample={() => download(sampleRestrictedHolidays(), "restricted-holidays-sample.json")}
          onExport={() => download(exportRestrictedPool(pool), "restricted-holidays.json")}
          onImport={(json, replace) => {
            const next = importRestrictedPool(json);
            const issue = configProblem({ ...config, restrictedHolidayPool: next });
            if (issue) throw new Error(issue);
            if (replace(next.length)) updateKey("restrictedHolidayPool", next);
          }}
        />
        <IoRow
          title="Developer Usage" count={usageCount(rhLedger)} {...rowProps}
          desc="One restricted holiday per developer per year. Keep exports private. They can include employee IDs, legacy names, sprints and quarters."
          onSample={() => download(sampleDeveloperUsage(), "developer-usage-sample.json")}
          onExport={() => download(exportDeveloperUsage(rhLedger || {}), "developer-usage.json")}
          onImport={async (json, replace) => {
            const next = importDeveloperUsage(json);
            if (!replace(usageCount(next))) return;
            await replaceRhLedger(next);
            if (sessionActive()) notify.success("Developer usage saved.");
          }}
        />
      </div>

      {error && <div className="settings-panel__error" role="alert">{error}</div>}
    </section>
  );
}
