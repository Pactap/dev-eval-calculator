import { useLayoutEffect, useRef, useState } from "react";
import { useConfig } from "../configStore.jsx";
import { hasLocalPasskey } from "../localPasskey.js";
import { validateHistory } from "../history.js";
import { fetchOriginalPdf } from "../archiveClient.js";
import { downloadBlob, sprintCoverage, sprintDigits } from "../utils.js";
import { DeveloperPicker } from "./DeveloperDirectory.jsx";
import "./ExportDialog.css";

const issued = new Intl.DateTimeFormat("en-IN", { dateStyle: "medium", timeStyle: "medium", timeZone: "Asia/Kolkata" });

export function ExportDialog({ onClose, onIssue, developer, directory, manualId, missingEmployee, manualEmployee, scopeLabel, sprints, onEmployeeId, exporting, quarterStart, quarterEnd, feedbackFields }) {
  const { configApiEnabled: shared, unlock, unlocked, adminRequest, sessionActive } = useConfig();
  const dialog = useRef(null);
  const request = useRef();
  const [step, setStep] = useState("role");
  const [pending, setPending] = useState(false);
  const [error, setError] = useState("");
  const [period, setPeriod] = useState(null);
  const busy = pending || exporting;
  const [retry, setRetry] = useState(0);
  const openCount = sprints.filter(s => !s.locked).length;
  const login = step === "login" || (step === "ready" && !unlocked);
  const developerId = step === "ready" && unlocked && shared && developer?.id;
  const developerRevision = developer?.revision;

  useLayoutEffect(() => {
    const node = dialog.current;
    node.showModal();
    return () => { request.current?.abort(); node.close(); };
  }, []);

  useLayoutEffect(() => {
    if (login && !busy) dialog.current.querySelector("input").focus();
  }, [login, busy]);

  useLayoutEffect(() => {
    setPeriod(null);
    if (!developerId) return;
    setError("");
    const controller = new AbortController();
    request.current = controller;
    adminRequest("/archive", { action: "period", developerId, developerRevision, quarterStart, quarterEnd })
      .then(result => {
        const { revision, reports } = validateHistory(result, developerId, true);
        if (result.qrRegistration !== true) throw new Error("The archive is not ready to register QR codes. Retry after the server update.");
        if (reports.some(({ snapshot: { plan } }) => plan.quarterStart !== quarterStart || plan.quarterEnd !== quarterEnd)) {
          throw new Error("The archive returned a different period. Refresh history before saving.");
        }
        if (!controller.signal.aborted) setPeriod({ revision, reports: reports.slice().reverse() });
      })
      .catch(err => { if (!controller.signal.aborted) setError(err.message); });
    return () => controller.abort();
  }, [adminRequest, developerId, developerRevision, quarterStart, quarterEnd, retry]);

  async function download(report) {
    const { signal } = request.current;
    setPending(true);
    setError("");
    try {
      const file = await fetchOriginalPdf(adminRequest, developer, report);
      if (!signal.aborted && sessionActive()) downloadBlob(file.blob, file.filename);
    } catch (err) {
      if (!signal.aborted && sessionActive()) setError(err.message);
    } finally {
      setPending(false);
    }
  }

  function chooseAdmin() {
    try {
      if (!shared && !hasLocalPasskey()) {
        setError("Choose Admin sign in to set up a local passphrase first.");
        return;
      }
      setError("");
      setStep(unlocked ? "ready" : "login");
    } catch (err) {
      setError(err.message);
    }
  }

  async function verify(e) {
    e.preventDefault();
    if (busy) return;
    const field = e.currentTarget.elements.passkey;
    const key = field.value;
    field.value = "";
    setPending(true);
    setError("");
    request.current = new AbortController();
    try {
      if (await unlock(key, request.current.signal)) setStep("ready");
      else setError(shared ? "Incorrect passkey." : "Incorrect local passphrase.");
    } catch (err) {
      setError(err instanceof TypeError ? "Could not verify access. Check your connection and try again." : err.message);
    } finally {
      setPending(false);
    }
  }

  return <dialog ref={dialog} className="card export-dialog" aria-labelledby="export-title" aria-describedby="export-scope"
    onCancel={e => { e.preventDefault(); if (!busy) onClose(); }}>
    <h2 id="export-title">Export report</h2>
    <p>{scopeLabel} · {quarterStart} – {quarterEnd}</p>
    <div id="export-scope" className="export-dialog__summary">
      <strong>{sprints.length === 1 ? "Sprint " : sprints.length + " sprints · "}{sprintCoverage(sprints)}</strong>
      {developerId ? <span>{developer.firstName} {developer.lastName} · {developer.empId}</span>
        : manualId && (!missingEmployee || step !== "role") && <span>Employee ID · {manualId}</span>}
      {openCount > 0 && <span>{openCount} open. Scores can still change.</span>}
    </div>
    {step === "role" ? <>
      {missingEmployee && <label className="export-dialog__employee">Employee ID{shared && " for General user"}
        <input className="input" value={manualEmployee} onChange={e => onEmployeeId(e.target.value)}
          maxLength={64} autoComplete="off" placeholder="Enter an employee ID" />
      </label>}
      <button className="btn export-dialog__role" disabled={busy || !manualId} onClick={() => onIssue(false)}
        aria-label="General user" aria-describedby="export-general">
        General user
        <span id="export-general">Download an unsigned copy. No sign-in, private feedback or archive save.</span>
      </button>
      <button className="btn export-dialog__role" disabled={busy || (!shared && !manualId)} onClick={chooseAdmin}
        aria-label="Admin" aria-describedby="export-admin">
        Admin
        <span id="export-admin">
          {!unlocked && (shared ? "Sign in with your Admin passkey. " : "Enter your local passphrase. ")}
          {shared ? "Sign, save to private history and download a copy." : "Sign and download in this browser."}
          {shared && !unlocked && " Admin stays unlocked until you sign out."}
        </span>
      </button>
    </> : login ? (
      <form id="export-login" onSubmit={verify} onChange={() => setError("")}>
        <label><span className="label">Admin passkey</span>
          <input className="input" type="password" name="passkey" autoComplete="off" required
            disabled={busy} aria-invalid={!!error} aria-describedby={error ? "export-error" : undefined} />
        </label>
        {!shared && <p>Use the local passphrase you set up in Admin.</p>}
      </form>
    ) : shared && !developer ? <>
      <p role="status">{manualId ? <>Select the developer with employee ID <strong>{manualId}</strong>.</>
        : "Select the developer whose archive will hold this report."}</p>
      <DeveloperPicker {...directory} disabled={busy || directory.disabled} onHistory={null} />
    </> : <p role="status">{shared
      ? <>The signed PDF, evaluation data and feedback will be saved in private history.
        {period?.reports.length > 0 && " An exact match downloads the saved original."}
        {period?.reports.some(r => r.withdrawn) && " Withdrawn reports cannot be downloaded."}</>
      : "This browser will sign and download the PDF. Verification works only in this browser profile."}</p>}
    {step === "ready" && unlocked && (!shared || developerId) && <fieldset className="export-dialog__feedback" disabled={busy}>
      <legend>Manager feedback <span>Optional</span></legend>
      {feedbackFields}
      <p>Visible to anyone with the signed PDF. Cancel keeps your draft.</p>
    </fieldset>}
    {developerId && !period && !error && <p role="status">Checking saved reports…</p>}
    {developerId && period && (period.reports.length === 0
      ? <p role="status">No saved reports for this period.</p>
      : <ul className="export-dialog__history" aria-label="Saved reports for this period" tabIndex={0}>
        {period.reports.map(report => {
          const { scope, sprints, summary } = report.snapshot;
          const label = scope === "sprint" ? "Sprint " + sprintDigits(sprints[0].number) : scope === "full" ? "Full" : "Progress";
          const time = issued.format(new Date(report.createdAt)) + " IST";
          return <li key={report.id}>
            <div>
              <strong>{label} v{report.version}</strong> · {report.withdrawn ? "Withdrawn" :
                <>{summary.ta.toFixed(2)} / {summary.tb.toFixed(2)} points</>}
              <div>{time}</div>
              {!report.withdrawn && scope !== "sprint" && <div>Sprints · {sprintCoverage(sprints)}</div>}
            </div>
            {!report.withdrawn && <button className="btn" disabled={busy} onClick={() => download(report)}
              aria-label={`Download previous ${label} v${report.version} · ${time}`}>Download previous</button>}
          </li>;
        })}
      </ul>)}
    {error && <p id="export-error" role="alert">{error}</p>}
    {error && developerId && !period && <button className="btn" disabled={busy} onClick={() => setRetry(n => n + 1)}>Retry history check</button>}
    <div className="report-actions">
      <button className="btn" disabled={busy} onClick={onClose}>Cancel</button>
      {login && <button className="btn btn--primary" form="export-login" disabled={busy}>{pending ? "Verifying…" : "Continue"}</button>}
      {step === "ready" && unlocked &&
        <button className="btn btn--primary" autoFocus disabled={busy || (shared && !period)} onClick={() => onIssue(true, period)}>
          {exporting ? "Generating…" : shared ? "Save and download" : "Sign and download"}
        </button>}
    </div>
  </dialog>;
}
