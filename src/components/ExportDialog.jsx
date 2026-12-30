import { useLayoutEffect, useRef, useState } from "react";
import { useConfig } from "../configStore.jsx";
import { hasLocalPasskey } from "../localPasskey.js";
import { DeveloperPicker } from "./DeveloperDirectory.jsx";
import "./ExportDialog.css";

export function ExportDialog({ onClose, onIssue, developer, directory, manualId, scopeLabel, exporting }) {
  const { configApiEnabled: shared, unlock, unlocked } = useConfig();
  const dialog = useRef(null);
  const request = useRef();
  const [step, setStep] = useState("role");
  const [pending, setPending] = useState(false);
  const [error, setError] = useState("");
  const busy = pending || exporting;
  const login = step === "login" || (step === "ready" && !unlocked);

  useLayoutEffect(() => {
    const node = dialog.current;
    node.showModal();
    return () => { request.current?.abort(); node.close(); };
  }, []);

  useLayoutEffect(() => {
    if (login && !busy) dialog.current.querySelector("input").focus();
  }, [login, busy]);

  function chooseAdmin() {
    try {
      if (!shared && !hasLocalPasskey()) {
        setError("Choose Admin sign in to set up a local passphrase first.");
        return;
      }
      setError("");
      setStep("login");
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
    <p id="export-scope">{scopeLabel}</p>
    {step === "role" ? <>
      <button className="btn export-dialog__role" disabled={busy} onClick={() => onIssue(false)}
        aria-label="General user" aria-describedby="export-general">
        General user
        <span id="export-general">Download an unsigned PDF{shared && " without saving it to the archive"}.</span>
      </button>
      <button className="btn export-dialog__role" disabled={busy} onClick={chooseAdmin}
        aria-label="Admin" aria-describedby="export-admin">
        Admin
        <span id="export-admin">{shared
          ? "Enter the passkey to save a signed PDF in private history and download a copy. Admin stays unlocked until you sign out."
          : "Use your local passphrase to sign and download the PDF."}</span>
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
      ? <>Save the signed PDF, scores and feedback in the private archive for <strong>{developer.firstName} {developer.lastName} · {developer.empId}</strong>.</>
      : "This browser will sign the PDF locally."}</p>}
    {error && <p id="export-error" role="alert">{error}</p>}
    <div className="report-actions">
      <button className="btn" disabled={busy} onClick={onClose}>Cancel</button>
      {login && <button className="btn btn--primary" form="export-login" disabled={busy}>{pending ? "Verifying…" : "Continue"}</button>}
      {step === "ready" && unlocked &&
        <button className="btn btn--primary" autoFocus disabled={busy || (shared && !developer)} onClick={() => onIssue(true)}>
          {exporting ? "Generating…" : shared ? "Save and download" : "Sign and download"}
        </button>}
    </div>
  </dialog>;
}
