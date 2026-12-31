import { sprintLabel } from "../utils.js";
import { useEffect, useState } from "react";
import { validReportId } from "../reportSignatures.js";
import { useConfig, verifyReport } from "../configStore.jsx";

function Icon({ path }) {
  return (
    <svg width="20" height="20" viewBox="0 0 24 24" fill="none" stroke="currentColor"
      strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
      <path d={path} />
    </svg>
  );
}

export function ReportScope({ provisional, onChange, disabled, completed, single, onSingle }) {
  return (
    <>
    <div className="report-scope" role="radiogroup" aria-label="Report type">
      {["Full evaluation", "Provisional"].map((label, i) => (
        <label key={label}>
          <input type="radio" name="report-type" checked={provisional === Boolean(i)}
            disabled={disabled} onChange={() => onChange(Boolean(i))} />
          <span>{label}</span>
        </label>
      ))}
    </div>
    {provisional && completed && <label className="sprint-scope">Include
      <select className="input" value={single} disabled={disabled} onChange={e => onSingle(e.target.value)}>
        <option value="">All completed sprints</option>
        {single && !completed.some(s => String(s.id) === single) && <option disabled value={single}>Choose a completed sprint</option>}
        {completed.map(s => <option key={s.id} value={s.id}>{sprintLabel(s)}</option>)}
      </select>
    </label>}
    </>
  );
}

function VerifyPdf({ hash }) {
  const { configApiEnabled } = useConfig();
  const [status, setStatus] = useState(null);
  const [attempt, setAttempt] = useState(0);
  const reportId = hash.startsWith("#verify/") && validReportId(hash.slice(8)) ? hash.slice(8) : undefined;

  const invalidLink = Boolean(hash && hash !== "#verify" && !reportId);
  useEffect(() => {
    if (!reportId) {
      if (invalidLink) setStatus({ message: "Invalid verification link. Scan the original code again or choose Verify another PDF to start a separate check." });
      return;
    }
    let active = true;
    setStatus({ pending: true, message: "Checking report ID…" });
    verifyReport(null, reportId).then(match => {
      if (active) setStatus({ match, message: match
        ? "Admin issuance verified. Match this ID to the printed report. This does not confirm current approval or changes to a copy."
        : "Report ID not registered. Check the code or ask the issuer for the original." });
    }).catch(error => {
      if (active) setStatus({ retry: true, message: "ID check incomplete. " + error.message });
    });
    return () => { active = false; };
  }, [reportId, invalidLink, attempt]);

  const check = async event => {
    const file = event.target.files?.[0];
    if (!file) return;
    event.target.value = "";
    setStatus({ pending: true, message: "Checking PDF…" });
    try {
      const match = await verifyReport(file, reportId);
      const source = reportId ? "the scanned report" : configApiEnabled ? "the shared registry" : "this browser profile";
      setStatus({
        match,
        message: match
          ? `Admin signature verified for ${file.name}. The file matches ${source}.`
          : `No valid Admin signature for ${file.name} matching ${source}. It may be unsigned, changed or a different report.`,
      });
    } catch (error) {
      const reason = error instanceof DOMException ? "Could not read the file. Choose the original PDF again." : error.message;
      setStatus({ message: `Could not verify ${file.name}. ${reason}` });
    }
  };

  return (
    <div id="verify" className="pdf-verifier" tabIndex={-1}>
      <h2><Icon path="M12 2 3.5 5v6c0 5 3.5 9 8.5 11 5-2 8.5-6 8.5-11V5z M8.5 12l2.5 2.5 5-5" />Verify PDF</h2>
      {reportId ? <code>Report ID {reportId}</code> : <p>Check whether an Admin-signed report has changed.</p>}
      {status && <p role="status" className={status.pending ? "" : status.match ? "positive" : "warning"}>{status.message}</p>}
      {status?.retry && <button className="btn" onClick={() => setAttempt(n => n + 1)}>Retry ID check</button>}
      <label className="btn report-file">
        <Icon path="M3 17V5a1 1 0 0 1 1-1h6l2 3h7a1 1 0 0 1 1 1v2M3 19l3-9h16l-3 9H3Z" />
        {status?.pending ? "Checking…" : reportId ? "Compare this PDF" : "Choose PDF"}
        <input id="verify-file" type="file" accept=".pdf,application/pdf"
          disabled={invalidLink || status?.pending} onChange={check} aria-describedby="verify-info" />
      </label>
      <small id="verify-info">{configApiEnabled
        ? "Only the fingerprint and any scanned ID are sent. Your file stays on this device."
        : "Local signatures can only be checked in this browser profile."}</small>
      {hash && hash !== "#verify" && <a href="#verify">Verify another PDF</a>}
    </div>
  );
}

export function ManagerFeedback({ feedback, disabled, onChange, rows }) {
  return <div className="manager-feedback">
    {Object.entries({ observations: "Manager observations", goals: "Development goals" }).map(([key, label]) =>
      <label key={key}>{label}
        <textarea className="input" rows={rows} maxLength={600} value={feedback[key] || ""} autoComplete="off"
          disabled={disabled} onChange={e => onChange({ ...feedback, [key]: e.target.value })} />
      </label>
    )}
  </div>;
}

export function ReportTools({ verifyHash, provisional, onChange, completed, single, onSingle, total, locked, eligible, exporting,
  blocked, onExport, employee, hasFeedback, feedbackFields, warnings }) {
  const { configApiEnabled, unlocked } = useConfig();
  return (
    <div className="card report-tools">
      <div className="report-create">
        <h2><Icon path="M14 2H6a2 2 0 0 0-2 2v16a2 2 0 0 0 2 2h12a2 2 0 0 0 2-2V8z M14 2v6h6 M8 12h8M8 16h6" />Create report</h2>
        <p aria-live="polite">{provisional
          ? <><strong>{eligible} of {total} qualify.</strong> Locked sprints must fall inside the period and end before today in India.</>
          : <><strong>{total} {total === 1 ? "sprint" : "sprints"} included.</strong> {locked === total ? "All are locked." : `${locked} locked and ${total - locked} open.`}</>}</p>
        <div className="report-actions">
          <ReportScope provisional={provisional} onChange={onChange} disabled={exporting} completed={completed} single={single} onSingle={onSingle} />
          <button className="btn btn--primary" disabled={exporting || blocked} onClick={onExport}>
            <Icon path="M12 3v12m-5-5 5 5 5-5M4 15v4a1 1 0 0 0 1 1h14a1 1 0 0 0 1-1v-4" />
            {exporting ? "Generating…" : "Export PDF"}
          </button>
        </div>
        <small>{configApiEnabled
          ? unlocked && !provisional && locked < total
            ? "To continue later, export as Admin. Open sprints are saved as a draft. Choose Resume in Report archive."
            : "Choose General user for an unsigned copy or Admin to sign and save the report to private history."
          : "Choose General user for an unsigned copy or Admin to sign in this browser."}</small>
      </div>
      <VerifyPdf key={String(unlocked) + verifyHash} hash={verifyHash} />
      <div className="report-notes">
        {warnings.length > 0 && <ul>{warnings.map(w => <li key={w}>{w}</li>)}</ul>}
        {unlocked && <details>
          <summary>Manager feedback <span>{hasFeedback ? "Included in Admin PDF" : "Optional"}</span></summary>
          <p>{!employee ? (configApiEnabled ? "Select a developer to add feedback." : "Enter an Employee ID to add feedback.")
            : provisional && !eligible ? "Choose a completed sprint to add feedback."
            : `Review these notes for ${employee} when exporting as Admin. Unsaved notes clear on sign-out or reload.`}</p>
          {feedbackFields}
        </details>}
      </div>
    </div>
  );
}
