import pactap from "../pactap.svg";
import mark from "../pactap-mark.svg";
import { useEffect, useRef, useState } from "react";
import { useConfig } from "../configStore.jsx";
import { createLocalPasskey, hasLocalPasskey } from "../localPasskey.js";

export function AdminUnlock() {
  const { unlock, configApiEnabled } = useConfig();
  const [creating, setCreating] = useState(() => !configApiEnabled && !hasLocalPasskey());
  const [pending, setPending] = useState(false);
  const [error, setError] = useState("");
  const request = useRef();
  useEffect(() => () => request.current?.abort(), []);

  async function signIn(event) {
    event.preventDefault();
    if (pending) return;
    const fields = event.currentTarget.elements;
    const key = fields.passkey.value;
    if (creating && key !== fields.confirmation.value) {
      setError("Passphrases do not match.");
      fields.confirmation.select();
      return;
    }
    fields.passkey.value = "";
    if (creating) fields.confirmation.value = "";
    setError("");
    setPending(true);
    request.current = new AbortController();
    try {
      if (creating) {
        await createLocalPasskey(key);
        setCreating(false);
      }
      if (!await unlock(key, request.current.signal)) {
        setError(configApiEnabled ? "Incorrect passkey." : "Incorrect local passphrase.");
      }
    } catch (err) {
      setError(err instanceof TypeError ? "Could not sign in. Check your connection and try again." : err.message);
    } finally {
      setPending(false);
    }
  }

  const label = configApiEnabled ? "Passkey" : creating ? "New local passphrase" : "Local passphrase";
  return (
    <main className="admin-login">
      <div className="admin-login__panel">
        <div className="admin-login__intro">
          <div className="admin-wordmark"><picture className="pactap-logo"><source media="(max-width: 1279px)" srcSet={mark} /><img src={pactap} alt="Pactap" /></picture>Performance Evaluation Centre</div>
          <div>
            <p className="eyebrow">{configApiEnabled ? "Shared workspace" : "Local workspace"}</p>
            <h2>{configApiEnabled ? "Developer evaluations" : "Calculator settings"}</h2>
            <p>{configApiEnabled
              ? "Manage developer profiles, review signed reports and set evaluation rules for your team."
              : "Manage scoring, holidays and local signatures in this browser. Developer profiles and report history require a shared Worker."}</p>
          </div>
        </div>
        <form className="admin-login__form" onSubmit={signIn} onChange={() => setError("")}>
          <h1>{creating ? "Set up local Admin" : "Admin sign in"}</h1>
          <p>{creating ? "Create a passphrase for this browser profile." : configApiEnabled
            ? "Enter your Admin passkey to continue." : "Use the passphrase for this browser profile."}</p>
          <label><span className="label">{label}</span>
            <input type="password" name="passkey" className="input" autoFocus required disabled={pending}
              autoComplete="off" placeholder={label} aria-invalid={!!error} />
          </label>
          {creating && <label><span className="label">Confirm passphrase</span>
            <input type="password" name="confirmation" className="input" required disabled={pending} autoComplete="new-password" />
          </label>}
          {error && <div role="alert">{error}</div>}
          <button className="btn btn--primary" disabled={pending}>
            {pending ? "Signing in…" : creating ? "Create and sign in" : "Sign in"}
          </button>
          <a href="#workspace"><span aria-hidden="true">←</span> Back to calculator</a>
        </form>
      </div>
    </main>
  );
}
