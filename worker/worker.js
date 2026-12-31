import { validReportId } from "../src/reportSignatures.js";
import { configProblem, reviveConfig, validateConfig } from "../src/configValidation.js";
import { validKey, validYear, validDate, validEntry, validLedger } from "../src/restrictedHolidays.js";
import { createAuthority, DOCUMENT_LIMIT, forward } from "./storage.js";
import { readDevelopers, updateDirectory, validateClaim, validateUsageImport } from "./directory.js";
import { archive, ARCHIVE_LIMIT } from "./archive.js";

const CLAIM_LIMIT = 16 * 1024;
const encoder = new TextEncoder();
const routes = new Map([
  ["/config", ["GET", "PUT"]],
  ["/developers", ["GET", "POST"]],
  ["/rh", ["GET", "PUT"]],
  ["/rh/claim", ["POST"]],
  ["/rh/release", ["POST"]],
  ["/archive", ["POST"]],
  ["/reports/verify", ["POST"]],
]);

// Bound the stream itself. Content-Length can be absent.
async function readBody(request, limit) {
  if (Number(request.headers.get("Content-Length")) > limit) return null;
  if (!request.body) return "";
  const reader = request.body.getReader();
  const decoder = new TextDecoder("utf-8", { fatal: true });
  let bytes = 0, text = "";
  while (true) {
    const { value, done } = await reader.read();
    if (done) return text + decoder.decode();
    bytes += value.byteLength;
    if (bytes > limit) {
      await reader.cancel();
      return null;
    }
    text += decoder.decode(value, { stream: true });
  }
}

function matchesPasskey(input, secret) {
  if (!input || input.length > 256) return false;
  let diff = input.length ^ secret.length;
  for (let i = 0; i < 256; i++) diff |= (input.charCodeAt(i) || 0) ^ (secret.charCodeAt(i) || 0);
  return diff === 0;
}

const validDigest = value => typeof value === "string" && /^[a-f0-9]{64}$/.test(value);
function verificationQuery(body) {
  let data;
  try { data = JSON.parse(body); } catch { return null; }
  if (!isObject(data) || !Object.keys(data).length) return null;
  return Object.entries(data).every(([key, value]) => key === "sha256" ? validDigest(value) :
    key === "reportId" && validReportId(value)) ? data : null;
}

export default {
  async fetch(request, env) {
    const { pathname } = new URL(request.url);
    const { method } = request;
    const headers = new Headers({
      "Content-Type": "application/json",
      // Cloudflare compression weakens the ETag needed for the next If-Match.
      "Cache-Control": "no-store, no-transform",
      "X-Content-Type-Options": "nosniff",
      "Vary": "Origin",
    });
    const error = (status, message) => Response.json(pathname === "/archive" ? { message } : { error: message }, { status, headers });
    const origin = request.headers.get("Origin");
    if (origin !== null) {
      const allowed = (env.ALLOWED_ORIGINS || "").split(",").map(s => s.trim());
      if (!origin || origin === "null" || !allowed.includes(origin)) return error(403, "Origin not allowed");
      headers.set("Access-Control-Allow-Origin", origin);
    }
    headers.set("Access-Control-Allow-Methods", "GET, PUT, POST, OPTIONS");
    headers.set("Access-Control-Allow-Headers", "Content-Type, X-Passkey, If-Match");
    headers.set("Access-Control-Expose-Headers", "ETag, Retry-After");
    if (!routes.has(pathname)) return error(404, "Not found");
    if (method === "OPTIONS") return new Response(null, { status: 204, headers });
    if (!routes.get(pathname).includes(method)) return error(405, "Method not allowed");

    try {
      const verifying = pathname === "/reports/verify";
      if (pathname !== "/config" || method !== "GET") {
        const secret = env.ADMIN_PASSKEY;
        if (!verifying && (!/^[!-~]{32,256}$/.test(secret || "") || secret === env.PASSKEY)) {
          return error(503, "Admin access unavailable");
        }
        const key = request.headers.get("CF-Connecting-IP") || "unknown";
        const { success } = await env.AUTH_LIMITER.limit({ key: verifying ? "verify:" + key : key });
        if (!success) {
          headers.set("Retry-After", "60");
          return error(429, "Too many requests");
        }
        if (!verifying && !matchesPasskey(request.headers.get("X-Passkey"), secret)) return error(401, "Invalid passkey");
      }
      let body;
      if (method !== "GET") {
        const type = request.headers.get("Content-Type")?.split(";")[0].trim().toLowerCase();
        if (type !== "application/json" || request.headers.has("Content-Encoding")) {
          return error(415, "Expected uncompressed application/json");
        }
        const limit = pathname === "/archive" ? ARCHIVE_LIMIT : verifying ? 128 : method === "POST" ? CLAIM_LIMIT : DOCUMENT_LIMIT;
        try { body = await readBody(request, limit); }
        catch { return error(400, "Invalid body"); }
        if (body === null) return error(413, "Body too large");
      }
      // During rollout, the object may still run the previous request contract.
      if (verifying && !verificationQuery(body)) return error(400, "Expected a report ID or SHA-256 fingerprint");
      // Forward only a bounded body and precondition. Credentials stop here.
      const etag = request.headers.get("If-Match");
      if (method === "PUT" && !etag) return error(428, "If-Match required");
      const internal = new Request("https://state.internal" + pathname, {
        method, body, headers: etag ? { "If-Match": etag } : {},
      });
      const response = await forward(internal, env);
      if (verifying) {
        const result = response.ok ? await response.json() : null;
        if (typeof result?.verified !== "boolean") return error(503, "Report registry unavailable");
        return new Response(JSON.stringify({ verified: result.verified }), { headers });
      }
      if (response.headers.has("ETag")) headers.set("ETag", response.headers.get("ETag"));
      return new Response(response.body, { status: response.status, headers });
    } catch {
      return error(503, "Service unavailable");
    }
  },
};

const isObject = value => value !== null && typeof value === "object" && !Array.isArray(value);
function validSettings(value) {
  try { return validateConfig(value); } catch { return false; }
}

function reply(data, status = 200, etag) {
  return Response.json(data, { status, headers: etag ? { ETag: etag } : {} });
}

async function handleRequest(request, env, store) {
  const { pathname } = new URL(request.url);
  if (!routes.get(pathname)?.includes(request.method)) return reply({ error: "Unknown operation" }, 404);
  if (pathname === "/reports/verify") {
    const query = verificationQuery(await request.text());
    if (!query) return reply({ error: "Expected a report ID or SHA-256 fingerprint" }, 400);
    const { reportId, sha256 } = query;
    const digest = reportId ? await store.ctx.storage.get("qr:" + reportId) : sha256;
    if (digest === undefined) return reply({ verified: false });
    if (!validDigest(digest)) throw new Error("Invalid report registry entry");
    const verified = await store.report(digest);
    if (reportId && !verified) throw new Error("Incomplete report registration");
    return reply({ verified: verified && (!sha256 || sha256 === digest) });
  }
  const directory = pathname === "/developers";
  if (directory && request.method === "GET") return reply({ developers: await readDevelopers(store) });
  const settings = pathname === "/config";
  const key = settings ? "scoring" : "rhLedger";
  const validate = settings ? validSettings : validLedger;
  const { value, etag } = await store.read(key, raw => (settings && raw === null) || validate(raw));
  if (request.method === "GET") return reply(settings ? value : { ok: true, ledger: value }, 200, etag);

  let data;
  try { data = await request.json(); } catch { return reply({ message: "Invalid JSON" }, 400); }
  if (directory) return updateDirectory(store, data, value, etag);
  if (pathname === "/archive") return archive(store, data, value);
  if (request.method === "PUT") {
    if (request.headers.get("If-Match") !== etag) return reply({ error: "Document changed" }, 412);
    if (!validate(data) || (settings && configProblem(reviveConfig(data)))) {
      return reply({ error: "Invalid document" }, 400);
    }
    if (!settings) {
      const issue = await validateUsageImport(store, value, data);
      if (issue) return issue;
    }
    const next = await store.write(key, data);
    return reply(settings ? { ok: true } : { ok: true, ledger: data }, 200, next);
  }

  const claiming = pathname === "/rh/claim";
  if (!claiming && pathname !== "/rh/release") return reply({ error: "Unknown operation" }, 404);
  if (!validKey(data?.devKey) || !validYear(data.year) || (claiming && !validEntry(data.entry, data.year))) {
    return reply({ error: "Invalid holiday request" }, 400);
  }
  const { devKey, year } = data;
  if (claiming) {
    const issue = await validateClaim(store, data);
    if (issue) return issue;
  }
  const old = claiming ? data.previous : data;
  const ledger = value;
  if (old !== undefined) {
    if (!validKey(old?.devKey) || !validYear(old.year) || !validDate(old.date, old.year)) {
      return reply({ error: "Invalid recorded slot" }, 400);
    }
    const byYear = Object.hasOwn(ledger, old.devKey) && ledger[old.devKey];
    if (!claiming && !byYear?.[old.year]) return reply({ ok: true, ledger }, 200, etag);
    if (byYear?.[old.year]?.date !== old.date) {
      return reply({ message: "Holiday record changed. Check Developer usage in Admin." }, 409);
    }
    delete byYear[old.year];
    if (!Object.keys(byYear).length) delete ledger[old.devKey];
  }
  if (claiming) {
    const existing = Object.hasOwn(ledger, devKey) && ledger[devKey][year];
    if (existing && existing.date !== data.entry.date) {
      return reply({ message: `Already used the ${year} restricted holiday on ${existing.date}.` }, 409);
    }
    const years = Object.hasOwn(ledger, devKey) ? ledger[devKey] : {};
    Object.defineProperty(ledger, devKey, {
      value: { ...years, [year]: data.entry }, enumerable: true, configurable: true, writable: true,
    });
    if (encoder.encode(JSON.stringify(ledger)).length > DOCUMENT_LIMIT) {
      return reply({ error: "Ledger too large" }, 413);
    }
  }
  const next = await store.write(key, ledger);
  return reply({ ok: true, ledger }, 200, next);
}

export const SharedState = createAuthority(async (...args) => {
  try { return await handleRequest(...args); }
  catch {
    return reply(new URL(args[0].url).pathname === "/archive"
      ? { message: "Archive unavailable. Please retry." } : { error: "Storage unavailable" }, 503);
  }
});
