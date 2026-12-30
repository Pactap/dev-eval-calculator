import { createContext, useContext, useState, useEffect, useCallback, useRef } from "react";
import { DEFAULT_CONFIG } from "./constants.js";
import { reviveConfig } from "./configValidation.js";
import { loadLedger, saveLedger, recordRh, clearRh } from "./restrictedHolidays.js";
import { verifyLocalPasskey } from "./localPasskey.js";
import { fingerprint, localReport } from "./reportSignatures.js";
import { useNotify } from "./notify.jsx";

const STORAGE_KEY = "devEvalConfig.v1";
const CONFIG_API = (import.meta.env.VITE_CONFIG_API || "").replace(/\/$/, "");
const ConfigContext = createContext(null);

async function api(path, { method = "GET", key, body, etag } = {}) {
  const url = new URL(CONFIG_API + path, window.location.origin);
  const loopback = ["localhost", "127.0.0.1", "[::1]"].includes(url.hostname);
  if (url.protocol !== "https:" && !(loopback && url.protocol === "http:")) {
    throw new Error("The shared API requires HTTPS.");
  }
  if (method === "PUT" && !etag) throw new Error("Load the shared document before replacing it.");
  const response = await fetch(url, {
    method, redirect: "error", cache: "no-store", credentials: "omit",
    headers: {
      ...(key && { "X-Passkey": key }),
      ...(body && { "Content-Type": "application/json" }),
      ...(etag && { "If-Match": etag }),
    },
    body: JSON.stringify(body),
  });
  const revision = response.headers.get("ETag");
  if (response.ok && !revision && !path.startsWith("/reports/")) throw new Error("Shared API did not supply a revision.");
  return { response, revision };
}

function loadConfig() {
  try {
    const raw = localStorage.getItem(STORAGE_KEY);
    return raw ? reviveConfig(JSON.parse(raw)) : DEFAULT_CONFIG;
  } catch {
    return DEFAULT_CONFIG;
  }
}

export function ConfigProvider({ children }) {
  const notify = useNotify();
  const [config, setConfig] = useState(loadConfig);
  const [unlocked, setUnlocked] = useState(false);
  const [rhLedger, setRhLedger] = useState(() => (CONFIG_API ? {} : loadLedger()));
  const session = useRef(null);
  const configTag = useRef(null);
  const saves = useRef(Promise.resolve());
  const dirtyRef = useRef(false);
  const [configSync, setConfigSync] = useState("idle");

  const lock = useCallback(() => {
    session.current = null;
    if (CONFIG_API) setRhLedger({});
    setUnlocked(false);
  }, []);

  const unlock = useCallback(async key => {
    if (CONFIG_API) {
      // Authorize before showing private panels. Never fall back to local access.
      const { response, revision } = await api("/rh", { key });
      if (response.status === 401) return false;
      if (response.status === 429) throw new Error("Too many requests. Try again in a minute.");
      if (!response.ok) throw new Error("Could not verify access to the shared Worker.");
      const { ledger } = await response.json();
      if (!ledger || typeof ledger !== "object" || Array.isArray(ledger)) throw new Error("Invalid ledger.");
      session.current = { key, ledgerTag: revision };
      setRhLedger(ledger);
    } else if (!await verifyLocalPasskey(key)) {
      return false;
    }
    setUnlocked(true);
    return true;
  }, []);

  useEffect(() => {
    // Preserve invalid legacy data for recovery until an edit or valid hydration.
    if (config === DEFAULT_CONFIG && !dirtyRef.current) return;
    try { localStorage.setItem(STORAGE_KEY, JSON.stringify(config)); } catch {}
  }, [config]);

  useEffect(() => {
    if (!CONFIG_API) return;
    let cancelled = false;
    api("/config").then(async ({ response, revision }) => {
      if (!response.ok) throw new Error("Configuration unavailable");
      const remote = await response.json();
      if (cancelled || dirtyRef.current) return;
      if (remote !== null) setConfig(reviveConfig(remote));
      configTag.current = revision;
    }).catch(() => {
      if (!cancelled) {
        setConfigSync("error");
        notify.warning("Working offline — using this browser's saved configuration.");
      }
    });
    return () => { cancelled = true; };
  }, [notify]);

  // Serialize debounced saves so consecutive edits use the previous response's ETag.
  useEffect(() => {
    if (!CONFIG_API || !unlocked || !dirtyRef.current) return;
    let cancelled = false;
    setConfigSync("saving");
    const timer = setTimeout(() => {
      saves.current = saves.current.then(async () => {
        if (cancelled) return;
        const { response, revision } = await api("/config", {
          method: "PUT", key: session.current.key, body: config, etag: configTag.current,
        });
        if (response.status === 412) {
          setConfigSync("conflict");
          notify.warning("Shared settings changed. Export your edits and evaluation before reloading.");
          return;
        }
        if (!response.ok) throw new Error("Configuration save failed");
        configTag.current = revision;
        if (!cancelled) {
          dirtyRef.current = false;
          setConfigSync("saved");
        }
      }).catch(() => {
        if (!cancelled) setConfigSync("error");
      });
    }, 1000);
    return () => { cancelled = true; clearTimeout(timer); };
  }, [config, unlocked, notify]);

  const reportSignature = async (file, action) => {
    const registering = action === "register";
    if (registering && !unlocked) throw new Error("Unlock Admin to sign reports.");
    const sha256 = await fingerprint(file);
    if (!CONFIG_API) return localReport(sha256, registering);
    const key = registering ? session.current?.key : undefined;
    if (registering && !key) throw new Error("Unlock Admin to sign reports.");
    const { response } = await api("/reports/" + action, { method: "POST", key, body: { sha256 } });
    if (response.status === 401) throw new Error("Lock and unlock Admin with the current passkey.");
    if (response.status === 429) throw new Error("Too many requests. Try again in a minute.");
    if (!response.ok) throw new Error("The report registry is unavailable. Try again later.");
    const { verified } = await response.json();
    if (typeof verified !== "boolean") throw new Error("Invalid report registry response.");
    return verified;
  };

  const rhUsage = useCallback((devKey, year) => {
    if (!devKey || !year) return null;
    return rhLedger[devKey]?.[year] || null;
  }, [rhLedger]);

  const writeRh = useCallback(async (path, body, method = "POST") => {
    const auth = session.current;
    if (!auth) throw new Error("Unlock Admin to change restricted holidays.");
    const { response, revision } = await api("/rh" + path, {
      method, body, key: auth.key, etag: method === "PUT" ? auth.ledgerTag : undefined,
    });
    if (response.status === 412) throw new Error("Usage changed. Lock and unlock Admin, then reconcile your file.");
    const result = await response.json().catch(() => ({}));
    if (!response.ok || !result.ledger) {
      throw new Error(result.message || `Could not save restricted holiday usage (${response.status}).`);
    }
    if (auth === session.current) {
      auth.ledgerTag = revision;
      setRhLedger(result.ledger);
    }
  }, []);

  const claimRh = useCallback(async (devKey, year, entry, previous) => {
    if (CONFIG_API) return writeRh("/claim", { devKey, year, entry, previous });
    setRhLedger(recordRh(devKey, year, entry, previous));
  }, [writeRh]);

  const releaseRh = useCallback(async (devKey, year, date) => {
    if (CONFIG_API) return writeRh("/release", { devKey, year, date });
    setRhLedger(clearRh(devKey, year, date));
  }, [writeRh]);

  const replaceRhLedger = useCallback(async (ledger) => {
    if (CONFIG_API) return writeRh("", ledger, "PUT");
    saveLedger(ledger);
    setRhLedger(ledger);
  }, [writeRh]);

  // With a server, recording an RH is a write and needs the passkey; local-only stays open.
  const rhWritable = CONFIG_API ? unlocked : true;

  // Every admin edit marks the config dirty so the auto-save effect persists it.
  const reset = useCallback(() => { dirtyRef.current = true; setConfig(DEFAULT_CONFIG); }, []);

  const updateWeights = useCallback((weights) => {
    dirtyRef.current = true;
    setConfig(c => ({ ...c, weights: { ...c.weights, ...weights } }));
  }, []);

  const updateKey = useCallback((key, value) => {
    dirtyRef.current = true;
    setConfig(c => ({ ...c, [key]: value }));
  }, []);

  const exportJson = useCallback(() => JSON.stringify(config), [config]);

  const importJson = useCallback((jsonStr) => {
    let parsed;
    try {
      parsed = JSON.parse(jsonStr);
    } catch {
      throw new Error("File is not valid JSON.");
    }
    const next = reviveConfig(parsed);
    dirtyRef.current = true;
    setConfig(next);
  }, []);

  return (
    <ConfigContext.Provider value={{
      config, reset,
      updateWeights, updateKey,
      exportJson, importJson,
      configApiEnabled: !!CONFIG_API, configSync, reportSignature,
      unlocked, unlock, lock,
      rhUsage, claimRh, releaseRh, rhWritable, rhLedger, replaceRhLedger,
    }}>
      {children}
    </ConfigContext.Provider>
  );
}

export function useConfig() {
  const ctx = useContext(ConfigContext);
  if (!ctx) throw new Error("useConfig must be within ConfigProvider");
  return ctx;
}
