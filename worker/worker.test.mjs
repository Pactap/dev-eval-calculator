import test from "node:test";
import assert from "node:assert/strict";
import worker, { SharedState } from "./worker.js";
import { fakeNamespace } from "./storage.fake.mjs";
import { fingerprint } from "../src/reportSignatures.js";
import { jsPDF } from "jspdf";

const KEY = "not-a-real-credential-just-test-data";
const ORIGIN = "https://app.example";
function mkEnv() {
  const env = {
    ADMIN_PASSKEY: KEY, ALLOWED_ORIGINS: ORIGIN,
    AUTH_LIMITER: { limit: async () => ({ success: true }) },
    CONFIG: { store: {}, async get(k) { return this.store[k] ?? null; } },
  };
  const developers = ["a1", "a2", "a", "b", "test", "pt1042"].map(id => ({
    id, empId: id.toUpperCase(), revision: 1, active: true, intervals: [{ start: "2020-01-01", end: null }],
  }));
  env.SHARED_STATE = fakeNamespace(SharedState, env, new Map([["developers", developers]]));
  return env;
}
function request(path, method, body, key, headers = {}) {
  return new Request("https://x" + path, {
    method, body,
    headers: {
      "Content-Type": "application/json",
      ...(method === "PUT" && { "If-Match": '"0"' }),
      ...(key && { "X-Passkey": key }), ...headers,
    },
  });
}
const req = (method, body, key) => request("/config", method, body, key);
function reqTo(path, method, body, key) {
  if (path === "/rh/claim" && body?.devKey) {
    body = { developerId: body.devKey, developerRevision: 1, ...body, entry: { empId: body.devKey.toUpperCase(), ...body.entry } };
  }
  return request(path, method, JSON.stringify(body), key);
}
const usage = async env => (await (await worker.fetch(reqTo("/rh", "GET", undefined, KEY), env)).json()).ledger;

test("report operations fail closed when the object has an older contract", async () => {
  const env = mkEnv();
  const body = { sha256: "a".repeat(64) };
  const state = env.SHARED_STATE.get("global");
  assert.equal((await state.fetch(reqTo("/future", "POST", {}))).status, 404);
  assert.equal((await state.fetch(request("/reports/register", "GET"))).status, 404);
  for (const status of [400, 200]) {
    state.fetch = async () => Response.json({ error: "Old handler" }, { status });
    const response = await worker.fetch(reqTo("/reports/verify", "POST", body), env);
    assert.equal(response.status, 503);
    assert.deepEqual(await response.json(), { error: "Report registry unavailable" });
  }
});

test("restore a synthetic registry and migrated documents without rereading legacy KV", async () => {
  const env = mkEnv();
  const records = new Map();
  env.SHARED_STATE = fakeNamespace(SharedState, env, records);
  const config = { weights: { ph: 0.4 } };
  const ledger = { test01: { 2027: { date: "2027-03-10", empId: "TEST01", sprintName: "Sprint 003", quarterLabel: "Q1" } } };
  env.CONFIG.store = { scoring: JSON.stringify(config), rhLedger: JSON.stringify(ledger) };
  const read = async () => (await worker.fetch(req("GET"), env)).json();
  assert.deepEqual(await read(), config);
  assert.deepEqual(await usage(env), ledger);
  const pdf = new jsPDF().text("Synthetic restore check", 20, 20).output("blob");
  const report = async (file, register = false) => {
    const body = { sha256: await fingerprint(file) };
    // Seed a pre-archive signature directly. No public route can issue one.
    if (register) return env.SHARED_STATE.get("global").report(body.sha256, {});
    const response = await worker.fetch(reqTo("/reports/verify", "POST", body), env);
    assert.equal(response.status, 200);
    return (await response.json()).verified;
  };
  assert.equal(await report(pdf, true), true);
  // Never persist or print the synthetic signing material.
  const snapshot = structuredClone(records);
  records.clear();
  env.CONFIG.get = () => { throw new Error("KV retired"); };
  assert.equal(await report(pdf), false);
  env.SHARED_STATE = fakeNamespace(SharedState, env, snapshot);
  assert.deepEqual(await read(), config);
  assert.deepEqual(await usage(env), ledger);
  assert.equal(await report(pdf), true);
  const updated = new Blob([pdf, " "]);
  assert.equal(await report(updated), false);
  assert.equal(await report(updated, true), true);
  assert.equal(await report(pdf), true);
  for (const missing of ["signing-public-v1", "signing-private-v1"]) {
    const incomplete = new Map(snapshot);
    incomplete.delete(missing);
    env.SHARED_STATE = fakeNamespace(SharedState, env, incomplete);
    const before = structuredClone(incomplete);
    await assert.rejects(env.SHARED_STATE.get("global").report("b".repeat(64), {}), /Incomplete/);
    assert.deepEqual(incomplete, before);
  }
});

test("GET returns null before anything is stored", async () => {
  const r = await worker.fetch(req("GET"), mkEnv());
  assert.equal(r.status, 200);
  assert.equal(await r.text(), "null");
});

test("PUT with wrong key is rejected, config untouched", async () => {
  const env = mkEnv();
  const r = await worker.fetch(req("PUT", '{"weights":{}}', "nope"), env);
  assert.equal(r.status, 401);
  assert.equal(env.CONFIG.store.scoring, undefined);
});

test("PUT with correct key persists; GET returns it", async () => {
  const env = mkEnv();
  const put = await worker.fetch(req("PUT", '{"weights":{"ph":0.4}}', KEY), env);
  assert.equal(put.status, 200);
  assert.deepEqual(await put.json(), { ok: true });
  const get = await worker.fetch(req("GET"), env);
  assert.equal(await get.text(), '{"weights":{"ph":0.4}}');
});

test("PUT with correct key but invalid JSON is 400", async () => {
  const r = await worker.fetch(req("PUT", "not json", KEY), mkEnv());
  assert.equal(r.status, 400);
});

test("new scoring settings follow the UI checks and legacy settings remain repairable", async () => {
  const env = mkEnv();
  const legacy = { weights: { ph: 0.7 } };
  env.CONFIG.store.scoring = JSON.stringify(legacy);
  const date = "2026-06-01";
  for (const config of [
    legacy, { holidays: [date], restrictedHolidayPool: [{ date }] },
    { codeQualityOptions: [{ label: "Good", multiplier: 1 }, { label: " good ", multiplier: 1 }] },
    { efficiencyBands: [{ label: "Invalid", min: 5, max: 2, multiplier: 1 }] },
  ]) {
    assert.equal((await worker.fetch(reqTo("/config", "PUT", config, KEY), env)).status, 400);
  }
  const current = await worker.fetch(req("GET"), env);
  assert.equal(current.headers.get("ETag"), '"0"');
  assert.deepEqual(await current.json(), legacy);
  assert.equal((await worker.fetch(reqTo("/config", "PUT", { weights: { ph: "0.4" } }, KEY), env)).status, 200);
});

test("OPTIONS preflight carries CORS headers", async () => {
  const r = await worker.fetch(req("OPTIONS"), mkEnv());
  assert.equal(r.headers.get("Access-Control-Allow-Methods"), "GET, PUT, POST, OPTIONS");
});

/* ---- restricted-holiday quota ledger ---- */

test("GET /rh is passkey-gated (holds employee IDs); empty ledger with the key", async () => {
  assert.equal((await worker.fetch(reqTo("/rh", "GET"), mkEnv())).status, 401); // no key
  const r = await worker.fetch(reqTo("/rh", "GET", undefined, KEY), mkEnv());
  assert.equal(r.status, 200);
  assert.deepEqual(await r.json(), { ok: true, ledger: {} });
});

test("POST /rh/claim without the passkey is rejected", async () => {
  const env = mkEnv();
  const r = await worker.fetch(reqTo("/rh/claim", "POST", { devKey: "a1", year: "2026", entry: { date: "2026-03-06" } }), env);
  assert.equal(r.status, 401);
  assert.equal(env.CONFIG.store.rhLedger, undefined);
});

test("POST /rh/claim with the passkey records the entry", async () => {
  const env = mkEnv();
  const r = await worker.fetch(reqTo("/rh/claim", "POST", { devKey: "a1", year: "2026", entry: { date: "2026-03-06", label: "Holi" } }, KEY), env);
  assert.equal(r.status, 200);
  const { ledger } = await r.json();
  assert.equal(ledger.a1["2026"].date, "2026-03-06");
});

test("server enforces one per dev per year: a different date is 409, same date is idempotent", async () => {
  const env = mkEnv();
  await worker.fetch(reqTo("/rh/claim", "POST", { devKey: "a1", year: "2026", entry: { date: "2026-03-06" } }, KEY), env);
  const dup = await worker.fetch(reqTo("/rh/claim", "POST", { devKey: "a1", year: "2026", entry: { date: "2026-06-05" } }, KEY), env);
  assert.equal(dup.status, 409);
  assert.equal((await usage(env)).a1["2026"].date, "2026-03-06"); // unchanged
  const same = await worker.fetch(reqTo("/rh/claim", "POST", { devKey: "a1", year: "2026", entry: { date: "2026-03-06" } }, KEY), env);
  assert.equal(same.status, 200);
});

test("different year and different dev each get their own quota", async () => {
  const env = mkEnv();
  await worker.fetch(reqTo("/rh/claim", "POST", { devKey: "a1", year: "2026", entry: { date: "2026-03-06" } }, KEY), env);
  const nextYear = await worker.fetch(reqTo("/rh/claim", "POST", { devKey: "a1", year: "2027", entry: { date: "2027-03-06" } }, KEY), env);
  const otherDev = await worker.fetch(reqTo("/rh/claim", "POST", { devKey: "a2", year: "2026", entry: { date: "2026-03-06" } }, KEY), env);
  assert.equal(nextYear.status, 200);
  assert.equal(otherDev.status, 200);
});

test("release frees the slot so a new date can be claimed", async () => {
  const env = mkEnv();
  await worker.fetch(reqTo("/rh/claim", "POST", { devKey: "a1", year: "2026", entry: { date: "2026-03-06" } }, KEY), env);
  const rel = await worker.fetch(reqTo("/rh/release", "POST", { devKey: "a1", year: "2026", date: "2026-03-06" }, KEY), env);
  assert.equal(rel.status, 200);
  const reclaim = await worker.fetch(reqTo("/rh/claim", "POST", { devKey: "a1", year: "2026", entry: { date: "2026-06-05" } }, KEY), env);
  assert.equal(reclaim.status, 200);
});

test("PUT /rh bulk-replaces the whole ledger (admin import), passkey-gated", async () => {
  const env = mkEnv();
  const ledger = { pt1042: { "2026": { date: "2026-03-06", name: "Holi", empId: "PT1042" } } };
  const noKey = await worker.fetch(reqTo("/rh", "PUT", ledger), env);
  assert.equal(noKey.status, 401);
  assert.equal(env.CONFIG.store.rhLedger, undefined);
  const ok = await worker.fetch(reqTo("/rh", "PUT", ledger, KEY), env);
  assert.equal(ok.status, 200);
  const get = await worker.fetch(reqTo("/rh", "GET", undefined, KEY), env);
  assert.deepEqual((await get.json()).ledger, ledger);
});

test("PUT /rh rejects a malformed entry with 400", async () => {
  const env = mkEnv();
  const badDate = await worker.fetch(reqTo("/rh", "PUT", { pt1: { "2026": { date: "nope" } } }, KEY), env);
  assert.equal(badDate.status, 400);
  const yearMismatch = await worker.fetch(reqTo("/rh", "PUT", { pt1: { "2026": { date: "2027-03-06" } } }, KEY), env);
  assert.equal(yearMismatch.status, 400);
  const notObject = await worker.fetch(reqTo("/rh", "PUT", { pt1: "x" }, KEY), env);
  assert.equal(notObject.status, 400);
  assert.equal(env.CONFIG.store.rhLedger, undefined); // nothing persisted
});

test("claim rejects a malformed year/date with 400", async () => {
  const env = mkEnv();
  const badYear = await worker.fetch(reqTo("/rh/claim", "POST", { devKey: "a1", year: "26", entry: { date: "2026-03-06" } }, KEY), env);
  assert.equal(badYear.status, 400);
  const badDate = await worker.fetch(reqTo("/rh/claim", "POST", { devKey: "a1", year: "2026", entry: { date: "March 6" } }, KEY), env);
  assert.equal(badDate.status, 400);
  const yearMismatch = await worker.fetch(reqTo("/rh/claim", "POST", { devKey: "a1", year: "2026", entry: { date: "2027-03-06" } }, KEY), env);
  assert.equal(yearMismatch.status, 400);
});

test("moving a claim checks the old date and saves both changes together", async () => {
  const env = mkEnv();
  const post = (path, data) => worker.fetch(reqTo("/rh/" + path, "POST", data, KEY), env);
  const slot = { devKey: "test", year: "2026" };
  const previous = { ...slot, date: "2026-06-01" };
  await post("claim", { ...slot, entry: { date: previous.date } });
  const move = { ...slot, previous, entry: { date: "2026-06-02" } };
  assert.equal((await post("claim", move)).status, 200);
  assert.equal((await post("release", previous)).status, 409);
  assert.equal((await post("claim", { ...move, year: "2027", entry: { date: "2027-06-01" } })).status, 409);
  assert.equal((await usage(env)).test["2026"].date, move.entry.date);
});

test("a failed KV read cannot overwrite ledger data", async () => {
  const env = mkEnv();
  env.CONFIG.get = async () => { throw new Error("offline"); };
  const res = await worker.fetch(reqTo("/rh/claim", "POST", {
    devKey: "test", year: "2026", entry: { date: "2026-06-01" },
  }, KEY), env);
  assert.equal(res.status, 503);
  assert.equal(env.CONFIG.store.rhLedger, undefined);
});

test("null claim and release bodies return 400", async () => {
  for (const path of ["/rh/claim", "/rh/release"]) {
    assert.equal((await worker.fetch(reqTo(path, "POST", null, KEY), mkEnv())).status, 400);
  }
});

test("a move into an occupied year leaves both claims in place", async () => {
  const env = mkEnv();
  const devKey = "test";
  const post = data => worker.fetch(reqTo("/rh/claim", "POST", { devKey, ...data }, KEY), env);
  for (const year of ["2026", "2027"]) {
    await post({ year, entry: { date: year + "-06-01" } });
  }
  const before = await usage(env);
  const result = await post({
    year: "2027", entry: { date: "2027-06-02" },
    previous: { devKey, year: "2026", date: "2026-06-01" },
  });
  assert.equal(result.status, 409);
  assert.deepEqual(await usage(env), before);
});

test("a dated release is idempotent when Admin already removed the entry", async () => {
  const res = await worker.fetch(reqTo("/rh/release", "POST", {
    devKey: "test", year: "2026", date: "2026-06-01",
  }, KEY), mkEnv());
  assert.equal(res.status, 200);
});

test("private fields cannot be published, including during migration", async () => {
  const env = mkEnv();
  const usage = { type: "developerUsage", usage: [{ employeeId: "TEST998" }] };
  for (const value of [usage, { weights: { ph: 0.2 }, ...usage }, { holidays: ["2026-02-30"] }]) {
    const response = await worker.fetch(reqTo("/config", "PUT", value, KEY), env);
    assert.equal(response.status, 400);
    assert.doesNotMatch(await response.text(), /TEST998/);
  }
  const migrated = mkEnv();
  migrated.CONFIG.store.scoring = JSON.stringify(usage);
  const res = await worker.fetch(req("GET"), migrated);
  assert.equal(res.status, 503);
  assert.doesNotMatch(await res.text(), /TEST998|usage/i);
  assert.equal(await (await worker.fetch(req("GET"), env)).text(), "null");
});

test("oversized legacy settings stay private and can be corrected before migration", async () => {
  const env = mkEnv();
  env.CONFIG.store.scoring = JSON.stringify({ holidayNames: { "2026-06-01": "é".repeat(524288) } });
  const response = await worker.fetch(req("GET"), env);
  assert.equal(response.status, 503);
  assert.doesNotMatch(await response.text(), /holidayNames/);
  env.CONFIG.store.scoring = '{"holidays":[]}';
  assert.deepEqual(await (await worker.fetch(req("GET"), env)).json(), { holidays: [] });
});

test("only an exact approved browser origin receives CORS access", async () => {
  for (const origin of ["null", "https://other.example", ORIGIN + ".other.example"]) {
    for (const method of ["OPTIONS", "GET"]) {
      const res = await worker.fetch(request("/rh", method, undefined, KEY, { Origin: origin }), mkEnv());
      assert.equal(res.status, 403);
      assert.equal(res.headers.get("Access-Control-Allow-Origin"), null);
    }
  }
  const r = await worker.fetch(request("/rh", "GET", undefined, KEY, { Origin: ORIGIN }), mkEnv());
  assert.equal(r.headers.get("Access-Control-Allow-Origin"), ORIGIN);
  assert.match(r.headers.get("Cache-Control"), /no-store/);
  assert.match(r.headers.get("Access-Control-Expose-Headers"), /ETag/i);
});

test("shared document revisions stay strong for If-Match through Cloudflare", async () => {
  const env = mkEnv();
  for (const path of ["/config", "/rh"]) {
    const res = await worker.fetch(request(path, "GET", undefined, KEY, { "Accept-Encoding": "gzip, br" }), env);
    assert.equal(res.headers.get("ETag"), '"0"');
    assert.match(res.headers.get("Cache-Control"), /\bno-transform\b/);
  }
});

test("fingerprint-only registration retired, public checks disclose only the signature result", async () => {
  const env = mkEnv();
  const report = { sha256: "a".repeat(64) };
  const check = (body = report) => worker.fetch(reqTo("/reports/verify", "POST", body), env);
  const sign = (body = report, key = KEY) => worker.fetch(reqTo("/reports/register", "POST", body, key), env);
  assert.equal((await sign(report, "")).status, 404);
  assert.equal((await sign()).status, 404);
  assert.deepEqual(await (await check()).json(), { verified: false });
  for (const invalid of [{ ...report, employee: "test" }, { sha256: "a".repeat(63) }, null]) {
    assert.equal((await check(invalid)).status, 400);
  }
  assert.equal((await check({ sha256: "x".repeat(150) })).status, 413);
  const other = { sha256: "b".repeat(64) };
  await env.SHARED_STATE.get("global").report(report.sha256, {});
  assert.deepEqual(await (await check(other)).json(), { verified: false });
  assert.deepEqual(await (await check()).json(), { verified: true });
  assert.deepEqual(env.CONFIG.store, {});
  env.AUTH_LIMITER.limit = async () => ({ success: false });
  assert.equal((await check()).status, 429);
});

test("protect every private route with throttling and a fresh secret", async () => {
  const env = mkEnv();
  const seen = [];
  env.AUTH_LIMITER.limit = async ({key}) => { seen.push(key); return { success: false }; };
  for (const [path, method] of [["/config","PUT"],["/rh","GET"],["/rh","PUT"],["/rh/claim","POST"],["/rh/release","POST"],["/developers","GET"],["/developers","POST"],["/archive","POST"]]) {
    const r = await worker.fetch(request(path, method, undefined, KEY, { "CF-Connecting-IP": "192.0.2.5" }), env);
    assert.equal(r.status, 429);
    assert.equal(r.headers.get("Retry-After"), "60");
  }
  assert.deepEqual(seen, Array(8).fill("192.0.2.5"));
  assert.equal((await worker.fetch(req("GET"), env)).status, 200);
  for (const patch of [{ AUTH_LIMITER: undefined }, { ADMIN_PASSKEY: undefined, PASSKEY: KEY }, { ADMIN_PASSKEY: "short" }, { PASSKEY: KEY }]) {
    assert.equal((await worker.fetch(reqTo("/rh", "GET", undefined, KEY), { ...mkEnv(), ...patch })).status, 503);
  }
});

test("reject oversized requests even without Content-Length and require JSON", async () => {
  const env = mkEnv();
  const huge = "x".repeat(16 * 1024 + 1);
  for (const headers of [{}, { "Content-Length": "1" }]) {
    const r = await worker.fetch(request("/rh/claim", "POST", huge, KEY, headers), env);
    assert.equal(r.status, 413);
  }
  const text = request("/config", "PUT", "{}", KEY, { "Content-Type": "text/plain" });
  assert.equal((await worker.fetch(text, env)).status, 415);
  assert.equal((await worker.fetch(req("PUT", " ".repeat(1024 * 1024 + 1), KEY), env)).status, 413);
});

test("parallel full replacements require current If-Match and cannot overwrite each other", async () => {
  for (const [path, value] of [["/rh", {}], ["/config", { holidays: [] }]]) {
    const env = mkEnv();
    const missing = reqTo(path, "PUT", value, KEY);
    missing.headers.delete("If-Match");
    assert.equal((await worker.fetch(missing, env)).status, 428);
    const writes = await Promise.all([1, 2].map(() => worker.fetch(reqTo(path, "PUT", value, KEY), env)));
    assert.deepEqual(writes.map(r => r.status).sort(), [200, 412]);
    const current = await worker.fetch(reqTo(path, "GET", undefined, KEY), env);
    assert.equal(current.headers.get("ETag"), '"1"');
    const retry = reqTo(path, "PUT", value, KEY);
    retry.headers.set("If-Match", current.headers.get("ETag"));
    assert.equal((await worker.fetch(retry, env)).headers.get("ETag"), '"2"');
  }
});

test("competing claims serialize, retaining both employees and enforcing the annual quota", async () => {
  const env = mkEnv();
  const claim = (devKey, date) => worker.fetch(reqTo("/rh/claim", "POST", { devKey, year: "2026", entry: { date } }, KEY), env);
  const results = await Promise.all([claim("a", "2026-05-01"), claim("a", "2026-05-04"), claim("b", "2026-05-05")]);
  assert.deepEqual(results.map(r => r.status).sort(), [200, 200, 409]);
  assert.deepEqual(Object.keys(await usage(env)).sort(), ["a", "b"]);
  assert.equal((await worker.fetch(reqTo("/rh", "PUT", {}, KEY), env)).status, 412);
  assert.equal((await worker.fetch(reqTo("/rh/release", "POST", { devKey: "a", year: "2026" }, KEY), env)).status, 400);
});
