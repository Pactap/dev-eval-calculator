import { useState } from "react";
import { useConfig } from "../configStore.jsx";
import { createLocalPasskey, hasLocalPasskey } from "../localPasskey.js";

/**
 * The single, centralized unlock/lock control for the whole Admin tab. Unlocking
 * (passkey) enables editing of every admin surface and reveals the write-only
 * panels (Bulk data, Developer usage); locking returns everything to read-only.
 */
export function AdminUnlock() {
  const { unlocked, unlock, lock, configApiEnabled } = useConfig();
  const [prompt, setPrompt] = useState("");
  const [pending, setPending] = useState(false);
  const [keyError, setKeyError] = useState("");
  const creating = prompt === "create";
  const label = configApiEnabled ? "Passkey" : creating ? "New local passphrase" : "Local passphrase";

  const openPrompt = () => {
    setKeyError("");
    try {
      setPrompt(configApiEnabled || hasLocalPasskey() ? "unlock" : "create");
    } catch (err) {
      setKeyError(err.message);
    }
  };

  const submitKey = async (e) => {
    e.preventDefault();
    if (pending) return;
    const fields = e.currentTarget.elements;
    const key = fields.passkey.value;
    if (creating && key !== fields.confirmation.value) {
      setKeyError("Passphrases do not match.");
      fields.confirmation.select();
      return;
    }
    setPending(true);
    setKeyError("");
    try {
      if (creating) {
        await createLocalPasskey(key);
        setPrompt("unlock");
      }
      if (await unlock(key)) setPrompt("");
      else setKeyError(configApiEnabled ? "Incorrect passkey." : "Incorrect local passphrase.");
    } catch (err) {
      setKeyError(configApiEnabled && err instanceof TypeError ? "Could not unlock. Check your connection and try again." : err.message);
    } finally {
      setPending(false);
    }
  };

  if (unlocked) {
    return <button className="btn btn--sm" onClick={lock} title="Return everything to read-only">Lock editing</button>;
  }

  return (
    <div className="admin-unlock">
      {prompt ? (
        <form className="admin-unlock__form" onSubmit={submitKey} onChange={() => setKeyError("")}>
          {creating && <small className="admin-unlock__err">Choose a passphrase for editing in this browser only.</small>}
          <input type="password" name="passkey" className="input" autoFocus required disabled={pending}
            autoComplete={creating ? "new-password" : "off"} placeholder={label} aria-label={label} />
          {creating && <input type="password" name="confirmation" className="input" required disabled={pending}
            autoComplete="new-password" placeholder="Confirm passphrase" aria-label="Confirm passphrase" />}
          <button className="btn btn--sm btn--primary" type="submit" disabled={pending}>
            {pending ? "Unlocking…" : creating ? "Create and unlock" : "Unlock"}
          </button>
        </form>
      ) : (
        <button className="btn btn--sm btn--primary" onClick={openPrompt}>
          Unlock to edit
        </button>
      )}
      {keyError && <div className="settings-panel__warn admin-unlock__err" role="alert">{keyError}</div>}
    </div>
  );
}
