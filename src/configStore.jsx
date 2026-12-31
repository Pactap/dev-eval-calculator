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

async function api(path, { method = "GET", key, body, etag, signal } = {}) {
  const url = new URL(CONFIG_API + path, window.location.origin);
  const loopback = ["localhost", "127.0.0.1", "[::1]"].includes(url.hostname);
  if (url.protocol !== "https:" && !(loopback && url.protocol === "http:")) {
    throw new Error("The shared API requires HTTPS.");
  }
  if (method === "PUT" && !etag) throw new Error("Load the shared document before replacing it.");
  const response = await fetch(url, {
    method, signal, redirect: "error", cache: "no-store", credentials: "omit",
    headers: {
      ...(key && { "X-Passkey": key }),
      ...(body && { "Content-Type": "application/json" }),
      ...(etag && { "If-Match": etag }),
    },
    body: JSON.stringify(body),
  });
  const revision = response.headers.get("ETag");
  if (response.ok && !revision && (path === "/config" || path.startsWith("/rh"))) throw new Error("Shared API did not supply a revision.");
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

function cacheConfig(config) {
  try { localStorage.setItem(STORAGE_KEY, JSON.stringify(config)); } catch {}
}

export function ConfigProvider({ children }) {
  const notify = useNotify();
  const [config, setConfig] = useState(loadConfig);
  const [unlocked, setUnlocked] = useState(false);
  const [rhLedger, setRhLedger] = useState({});
  const session = useRef(null);
  const generation = useRef(0);
  const acknowledged = useRef(config);
  const configTag = useRef(null);
  const dirtyRef = useRef(false);
  const [configSync, setConfigSync] = useState("idle");

  const lock = useCallback(() => {
    generation.current++;
    session.current?.controller?.abort();
    session.current = null;
    if (CONFIG_API) {
      if (dirtyRef.current || configTag.current) {
        const fallback = configTag.current ? "idle" : "error";
        setConfigSync(state => state === "conflict" ? state : fallback);
      }
      dirtyRef.current = false;
      setConfig(acknowledged.current);
    }
    notify.clear();
    setRhLedger({});
    setUnlocked(false);
  }, [notify]);

  useEffect(() => {
    window.addEventListener("pagehide", lock);
    return () => window.removeEventListener("pagehide", lock);
  }, [lock]);

  // Pin requests to the session that rendered the action, including after PDF generation.
  const current = session.current;
  const adminRequest = useCallback(async (path, body) => {
    if (!current || session.current !== current) throw new Error("Admin session ended.");
    const { response } = await api(path, { method: body ? "POST" : "GET", key: current.key, body });
    const result = await response.json().catch(() => null);
    if (session.current !== current) throw new Error("Admin session ended.");
    if (response.status === 401) {
      lock();
      throw new Error("Admin access expired. Sign in again.");
    }
    if (response.status === 429) throw new Error("Too many requests. Try again in a minute.");
    if (!response.ok || !result) throw new Error(result?.message || result?.error || "Private storage unavailable. Please retry.");
    if (result.ledger && result.ledgerTag) {
      current.ledgerTag = result.ledgerTag;
      setRhLedger(result.ledger);
    }
    return result;
  }, [current, lock]);

  const unlock = useCallback(async (key, signal) => {
    const previous = session.current;
    const started = generation.current;
    if (CONFIG_API) {
      // Authorize before showing private panels. Never fall back to local access.
      const { response, revision } = await api("/rh", { key, signal });
      if (response.status === 401) return false;
      if (response.status === 429) throw new Error("Too many requests. Try again in a minute.");
      if (!response.ok) throw new Error("Could not verify access to the shared Worker.");
      const { ledger } = await response.json();
      if (!ledger || typeof ledger !== "object" || Array.isArray(ledger)) throw new Error("Invalid ledger.");
      if (signal?.aborted || session.current !== previous || started !== generation.current) return false;
      // Export rechecks the passkey without starting another queue for the same Admin.
      if (previous && previous.key !== key) lock();
      session.current ??= { key, controller: new AbortController(), saves: Promise.resolve() };
      session.current.ledgerTag = revision;
      setRhLedger(ledger);
    } else {
      if (!await verifyLocalPasskey(key) || signal?.aborted || session.current !== previous || started !== generation.current) return false;
      session.current ??= {};
      setRhLedger(loadLedger());
    }
    setUnlocked(true);
    return true;
  }, [lock]);

  useEffect(() => {
    // Preserve invalid legacy data for recovery until an edit or valid hydration.
    if (!CONFIG_API && (config !== DEFAULT_CONFIG || dirtyRef.current)) cacheConfig(config);
  }, [config]);

  useEffect(() => {
    if (!CONFIG_API) return;
    let cancelled = false;
    api("/config").then(async ({ response, revision }) => {
      if (!response.ok) throw new Error("Configuration unavailable");
      const remote = await response.json();
      if (cancelled || dirtyRef.current) return;
      if (remote !== null) {
        acknowledged.current = reviveConfig(remote);
        setConfig(acknowledged.current);
        cacheConfig(acknowledged.current);
      }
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
    if (!CONFIG_API || !current || !dirtyRef.current) return;
    let cancelled = false;
    setConfigSync("saving");
    const timer = setTimeout(() => {
      current.saves = current.saves.then(async () => {
        if (cancelled || current !== session.current) return;
        const { response, revision } = await api("/config", {
          method: "PUT", key: current.key, body: config, etag: configTag.current, signal: current.controller.signal,
        });
        if (current !== session.current) return;
        if (response.status === 401) {
          lock();
          notify.error("Admin access expired. Unsaved settings were discarded.");
          return;
        }
        if (response.status === 412) {
          setConfigSync("conflict");
          notify.warning("Shared settings changed. Export your edits and evaluation before reloading.");
          return;
        }
        if (!response.ok) throw new Error("Configuration save failed");
        configTag.current = revision;
        acknowledged.current = config;
        cacheConfig(config);
        if (!cancelled) {
          dirtyRef.current = false;
          setConfigSync("saved");
        }
      }).catch(() => {
        if (!cancelled && current === session.current) setConfigSync("error");
      });
    }, 1000);
    return () => { cancelled = true; clearTimeout(timer); };
  }, [config, current, notify, lock]);

  const reportSignature = async (file, action) => {
    const registering = action === "register";
    if (registering && !unlocked) throw new Error("Sign in as Admin to sign reports.");
    const sha256 = await fingerprint(file);
    if (registering && (!current || current !== session.current)) throw new Error("Admin session ended.");
    if (!CONFIG_API) return localReport(sha256, registering);
    if (registering) throw new Error("Shared Admin reports must be archived.");
    const { response } = await api("/reports/verify", { method: "POST", body: { sha256 } });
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
    if (!auth) throw new Error("Sign in as Admin to change restricted holidays.");
    const { response, revision } = await api("/rh" + path, {
      method, body, key: auth.key, etag: method === "PUT" ? auth.ledgerTag : undefined,
    });
    if (auth !== session.current) throw new Error("Admin session ended.");
    if (response.status === 401) {
      lock();
      throw new Error("Admin access expired. Sign in again.");
    }
    if (response.status === 412) throw new Error("Usage changed. Sign out and sign in again, then reconcile your file.");
    const result = await response.json().catch(() => ({}));
    if (!response.ok || !result.ledger) {
      throw new Error(result.message || `Could not save restricted holiday usage (${response.status}).`);
    }
    if (auth !== session.current) throw new Error("Admin session ended.");
    auth.ledgerTag = revision;
    setRhLedger(result.ledger);
  }, [lock]);

  const requireAdmin = useCallback(() => {
    if (!current || current !== session.current) throw new Error("Sign in as Admin to make changes.");
  }, [current]);

  const claimRh = useCallback(async (devKey, year, entry, previous, developer) => {
    requireAdmin();
    if (CONFIG_API) return writeRh("/claim", { devKey, year, entry, previous,
      developerId: developer?.id, developerRevision: developer?.revision });
    setRhLedger(recordRh(devKey, year, entry, previous));
  }, [writeRh, requireAdmin]);

  const releaseRh = useCallback(async (devKey, year, date) => {
    requireAdmin();
    if (CONFIG_API) return writeRh("/release", { devKey, year, date });
    setRhLedger(clearRh(devKey, year, date));
  }, [writeRh, requireAdmin]);

  const replaceRhLedger = useCallback(async (ledger) => {
    requireAdmin();
    if (CONFIG_API) return writeRh("", ledger, "PUT");
    saveLedger(ledger);
    setRhLedger(ledger);
  }, [writeRh, requireAdmin]);

  const rhWritable = unlocked;

  // Every admin edit marks the config dirty so the auto-save effect persists it.
  const reset = useCallback(() => { requireAdmin(); dirtyRef.current = true; setConfig(DEFAULT_CONFIG); }, [requireAdmin]);

  const updateWeights = useCallback((weights) => {
    requireAdmin();
    dirtyRef.current = true;
    setConfig(c => ({ ...c, weights: { ...c.weights, ...weights } }));
  }, [requireAdmin]);

  const updateKey = useCallback((key, value) => {
    requireAdmin();
    dirtyRef.current = true;
    setConfig(c => ({ ...c, [key]: value }));
  }, [requireAdmin]);

  const exportJson = useCallback(() => JSON.stringify(config), [config]);

  const importJson = useCallback((jsonStr) => {
    let parsed;
    try {
      parsed = JSON.parse(jsonStr);
    } catch {
      throw new Error("File is not valid JSON.");
    }
    const next = reviveConfig(parsed);
    requireAdmin();
    dirtyRef.current = true;
    setConfig(next);
  }, [requireAdmin]);

  return (
    <ConfigContext.Provider value={{
      config, reset,
      updateWeights, updateKey,
      exportJson, importJson,
      configApiEnabled: !!CONFIG_API, configSync, reportSignature,
      unlocked, unlock, lock, adminRequest, sessionActive: () => !!current && current === session.current,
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
