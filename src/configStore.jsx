import { createContext, useContext, useState, useEffect, useCallback, useRef } from "react";
import { DEFAULT_CONFIG } from "./constants.js";
import { configProblem, reviveConfig } from "./configValidation.js";
import { validLedger, loadLedger, saveLedger, recordRh, clearRh } from "./restrictedHolidays.js";
import { verifyLocalPasskey } from "./localPasskey.js";
import { fingerprint, localReport, validatePdf } from "./reportSignatures.js";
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
  const deadline = AbortSignal.timeout(path === "/archive" ? 60000 : 15000);
  const response = await fetch(url, {
    method, signal: signal ? AbortSignal.any([signal, deadline]) : deadline, redirect: "error", cache: "no-store", credentials: "omit",
    headers: {
      ...(key && { "X-Passkey": key }),
      ...(body && { "Content-Type": "application/json" }),
      ...(etag && { "If-Match": etag }),
    },
    body: JSON.stringify(body),
  }).catch(error => {
    if (signal?.aborted) throw error;
    const reason = deadline.aborted ? "Request timed out." : "Could not reach the shared service.";
    const recovery = key && method !== "GET" ? " Check the saved state before retrying." : " Check your connection and retry.";
    throw new Error(reason + recovery);
  });
  const revision = response.headers.get("ETag");
  if (response.ok && !revision && (path === "/config" || path.startsWith("/rh"))) throw new Error("Shared API did not supply a revision.");
  return { response, revision };
}

export async function verifyReport(file, reportId) {
  if (file) await validatePdf(file);
  const sha256 = file ? await fingerprint(file) : undefined;
  if (!CONFIG_API) {
    if (reportId) throw new Error("Open this link in the shared calculator to check its ID.");
    try { return await localReport(sha256); }
    catch { throw new Error("Could not read local signatures. Check browser storage permissions."); }
  }
  const { response } = await api("/reports/verify", { method: "POST", body: { reportId, sha256 } });
  if (response.status === 429) throw new Error("Too many requests. Try again in a minute.");
  if (!response.ok) throw new Error("The report registry is unavailable. Try again later.");
  const result = await response.json().catch(() => null);
  if (typeof result?.verified !== "boolean") throw new Error("Incomplete registry response. Try again.");
  return result.verified;
}

function loadConfig() {
  try {
    const raw = localStorage.getItem(STORAGE_KEY);
    return raw ? reviveConfig(JSON.parse(raw)) : DEFAULT_CONFIG;
  } catch {
    return null;
  }
}

function cacheConfig(config) {
  try { localStorage.setItem(STORAGE_KEY, JSON.stringify(config)); return true; } catch { return false; }
}

export function ConfigProvider({ children }) {
  const notify = useNotify();
  const [initialConfig] = useState(loadConfig);
  const [config, setConfig] = useState(initialConfig ?? DEFAULT_CONFIG);
  useEffect(() => {
    if (!initialConfig && !CONFIG_API) notify.warning("Saved settings could not be read. Review the defaults before exporting.");
  }, [initialConfig, notify]);
  const [unlocked, setUnlocked] = useState(false);
  const [rhLedger, setRhLedger] = useState({});
  const session = useRef(null);
  const generation = useRef(0);
  const acknowledged = useRef(config);
  const configTag = useRef(null);
  const dirtyRef = useRef(false);
  const [configSync, setConfigSync] = useState("idle");
  const [retry, setRetry] = useState(0);
  const configIssue = configProblem(config);
  const saveLabel = useRef("Settings");
  const pendingError = useRef(null);

  const lock = useCallback(() => {
    generation.current++;
    session.current?.controller?.abort();
    session.current = null;
    if (dirtyRef.current || configTag.current) {
      const fallback = CONFIG_API && !configTag.current ? "error" : "idle";
      setConfigSync(state => state === "conflict" ? state : fallback);
    }
    dirtyRef.current = false;
    setConfig(acknowledged.current);
    pendingError.current = null;
    notify.clear();
    setRhLedger({});
    setUnlocked(false);
  }, [notify]);

  useEffect(() => {
    window.addEventListener("pagehide", lock);
    return () => window.removeEventListener("pagehide", lock);
  }, [lock]);

  const expireSession = useCallback(() => {
    lock();
    const message = "Admin access expired. Sign in again and check saved changes.";
    notify.error(message);
    throw new Error(message);
  }, [lock, notify]);

  // Pin requests to the session that rendered the action, including after PDF generation.
  const current = session.current;
  const adminRequest = useCallback(async (path, body) => {
    if (!current || session.current !== current) throw new Error("Admin session ended.");
    const { response } = await api(path, { method: body ? "POST" : "GET", key: current.key, body });
    const result = await response.json().catch(() => null);
    if (session.current !== current) throw new Error("Admin session ended.");
    if (response.status === 401) expireSession();
    if (response.status === 429) throw new Error("Too many requests. Try again in a minute.");
    if (!response.ok || !result || typeof result !== "object" || Array.isArray(result)) {
      const message = result?.message || result?.error;
      throw new Error(typeof message === "string" ? message : "Private storage unavailable. Check saved changes before retrying.");
    }
    if (path === "/developers" && body && (!result.developer || !Array.isArray(result.developers) ||
        !validLedger(result.ledger) || !result.ledgerTag)) {
      throw new Error("Developer save could not be confirmed. Refresh before retrying.");
    }
    if (result.ledger && result.ledgerTag) {
      current.ledgerTag = result.ledgerTag;
      setRhLedger(result.ledger);
    }
    return result;
  }, [current, expireSession]);

  const unlock = useCallback(async (key, signal) => {
    const previous = session.current;
    const started = generation.current;
    if (CONFIG_API) {
      // Authorize before showing private panels. Never fall back to local access.
      const { response, revision } = await api("/rh", { key, signal });
      if (response.status === 401) return false;
      if (response.status === 429) throw new Error("Too many requests. Try again in a minute.");
      if (!response.ok) throw new Error("Could not verify access to the shared Worker.");
      const { ledger } = await response.json().catch(() => ({})) || {};
      if (!validLedger(ledger)) throw new Error("Could not load holiday records. Sign in again to retry.");
      if (signal?.aborted || session.current !== previous || started !== generation.current) return false;
      if (previous && previous.key !== key) lock();
      session.current ??= { key, controller: new AbortController(), saves: Promise.resolve() };
      session.current.ledgerTag = revision;
      setRhLedger(ledger);
    } else {
      if (!await verifyLocalPasskey(key) || signal?.aborted || session.current !== previous || started !== generation.current) return false;
      const ledger = loadLedger();
      session.current ??= {};
      setRhLedger(ledger);
    }
    setUnlocked(true);
    return true;
  }, [lock]);

  useEffect(() => {
    if (CONFIG_API || !dirtyRef.current || configIssue) return;
    if (pendingError.current) notify.dismiss(pendingError.current);
    if (!cacheConfig(config)) {
      setConfigSync("error");
      pendingError.current = notify.error("Settings could not be saved in this browser. Export them before leaving.");
      return;
    }
    pendingError.current = null;
    acknowledged.current = config;
    dirtyRef.current = false;
    setConfigSync("saved");
    notify.success(saveLabel.current + " saved in this browser.");
  }, [config, configIssue, retry, notify]);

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
        notify.warning(initialConfig
          ? "Working offline — using this browser's saved configuration or defaults. Review scoring rules before exporting."
          : "Shared settings and browser storage are unavailable. Review the defaults before exporting.");
      }
    });
    return () => { cancelled = true; };
  }, [notify, initialConfig]);

  // Serialize debounced saves so consecutive edits use the previous response's ETag.
  useEffect(() => {
    if (!CONFIG_API || !current || !dirtyRef.current) return;
    if (configIssue) {
      setConfigSync("invalid");
      return;
    }
    let cancelled = false;
    const label = saveLabel.current;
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
        if (response.status === 429) throw new Error("Too many requests. Retry in a minute.");
        if (response.status === 413) throw new Error("Settings exceed the storage limit. Reduce the import size.");
        if (!response.ok || (await response.json().catch(() => null))?.ok !== true) {
          throw new Error("Save was not confirmed. Check the connection before retrying.");
        }
        if (current !== session.current) return;
        configTag.current = revision;
        acknowledged.current = config;
        cacheConfig(config);
        if (!cancelled) {
          dirtyRef.current = false;
          setConfigSync("saved");
          notify.dismiss(pendingError.current);
          notify.success(label + " saved to server.");
        }
      }).catch(error => {
        if (!cancelled && current === session.current) {
          setConfigSync("error");
          notify.dismiss(pendingError.current);
          pendingError.current = notify.error(label + " still pending. " + error.message);
        }
      });
    }, 1000);
    return () => { cancelled = true; clearTimeout(timer); };
  }, [config, current, configIssue, retry, notify, lock]);

  const signLocalReport = async file => {
    if (CONFIG_API || !unlocked) throw new Error("Local signing is unavailable.");
    const sha256 = await fingerprint(file);
    if (!current || current !== session.current) throw new Error("Admin session ended.");
    try { return await localReport(sha256, () => current === session.current); }
    catch { throw new Error("Could not save the signature. Check browser storage permissions."); }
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
    if (response.status === 401) expireSession();
    if (response.status === 412) throw new Error("Usage changed. Sign out and sign in again, then reconcile your file.");
    const result = await response.json().catch(() => ({}));
    if (auth !== session.current) throw new Error("Admin session ended.");
    if (response.status === 429) throw new Error("Too many holiday updates. Retry in a minute.");
    if (!response.ok || result?.ok !== true || !validLedger(result.ledger)) {
      throw new Error(result?.message || `Could not save restricted holiday usage (${response.status}).`);
    }
    auth.ledgerTag = revision;
    setRhLedger(result.ledger);
  }, [expireSession]);

  const requireAdmin = useCallback(() => {
    if (!current || current !== session.current) throw new Error("Sign in as Admin to make changes.");
  }, [current]);

  const checkLocalUsage = useCallback(() => {
    if (JSON.stringify(loadLedger()) !== JSON.stringify(rhLedger)) {
      throw new Error("Usage changed in another tab. Sign out and sign back in before editing.");
    }
  }, [rhLedger]);

  const claimRh = useCallback(async (devKey, year, entry, previous, developer) => {
    requireAdmin();
    if (CONFIG_API) return writeRh("/claim", { devKey, year, entry, previous,
      developerId: developer?.id, developerRevision: developer?.revision });
    checkLocalUsage();
    setRhLedger(recordRh(devKey, year, entry, previous));
  }, [writeRh, requireAdmin, checkLocalUsage]);

  const releaseRh = useCallback(async (devKey, year, date) => {
    requireAdmin();
    if (CONFIG_API) return writeRh("/release", { devKey, year, date });
    checkLocalUsage();
    setRhLedger(clearRh(devKey, year, date));
  }, [writeRh, requireAdmin, checkLocalUsage]);

  const replaceRhLedger = useCallback(async (ledger) => {
    requireAdmin();
    if (CONFIG_API) return writeRh("", ledger, "PUT");
    checkLocalUsage();
    saveLedger(ledger);
    setRhLedger(ledger);
  }, [writeRh, requireAdmin, checkLocalUsage]);

  const rhWritable = unlocked;

  // Every admin edit marks the config dirty so the auto-save effect persists it.
  const reset = useCallback(() => {
    requireAdmin();
    saveLabel.current = "Scoring defaults";
    dirtyRef.current = true;
    setConfig(({ holidays, holidayNames, restrictedHolidayPool }) => ({
      ...DEFAULT_CONFIG, holidays, holidayNames, restrictedHolidayPool,
    }));
  }, [requireAdmin]);

  const updateWeights = useCallback((weights) => {
    requireAdmin();
    dirtyRef.current = true;
    saveLabel.current = "Scoring weights";
    setConfig(c => ({ ...c, weights: { ...c.weights, ...weights } }));
  }, [requireAdmin]);

  const updateKey = useCallback((key, value) => {
    requireAdmin();
    dirtyRef.current = true;
    saveLabel.current = /holiday/i.test(key) ? "Holiday calendar" : "Scoring rules";
    setConfig(c => ({ ...c, [key]: value }));
  }, [requireAdmin]);

  const exportJson = useCallback(() => JSON.stringify(config), [config]);

  const importJson = useCallback((jsonStr, confirm) => {
    let parsed;
    try {
      parsed = JSON.parse(jsonStr);
    } catch {
      throw new Error("File is not valid JSON.");
    }
    const next = reviveConfig(parsed);
    const issue = configProblem(next);
    if (issue) throw new Error(issue);
    requireAdmin();
    if (confirm && !confirm(next)) return false;
    saveLabel.current = "Imported settings";
    dirtyRef.current = true;
    setConfig(next);
    return true;
  }, [requireAdmin]);

  return (
    <ConfigContext.Provider value={{
      config, reset, configIssue,
      retryConfig: configSync === "error" && dirtyRef.current && !configIssue && (!CONFIG_API || configTag.current) ? () => setRetry(n => n + 1) : null,
      updateWeights, updateKey,
      exportJson, importJson,
      configApiEnabled: !!CONFIG_API, configSync, signLocalReport,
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
