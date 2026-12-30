import test from "node:test";
import assert from "node:assert/strict";
import { jsPDF } from "jspdf";
import { createSprint, DEFAULT_CONFIG } from "../src/constants.js";
import { makeSnapshot } from "../src/lifecycle.js";
import { fingerprint } from "../src/reportSignatures.js";
import worker, { SharedState } from "./worker.js";
import { fakeNamespace } from "./storage.fake.mjs";

const developer = {
  id: "dev", active: true, revision: 1, empId: "001", firstName: "Test", lastName: "Developer",
  designation: "Engineer", doj: "2025-01-01", intervals: [{ start: "2025-01-01", end: null }],
};
const first = createSprint({ startDate: "2026-04-06", endDate: "2026-04-10", completedHours: "24", locked: true });
const last = createSprint({ number: 2, startDate: first.endDate, endDate: "2026-04-17", completedHours: "22", locked: true });
const snapshot = (input = {}) => makeSnapshot({
  developer, quarterStart: first.startDate, quarterEnd: last.endDate, quarterLabel: "Q1",
  quarterBase: 90, dailyCapacity: 6, config: DEFAULT_CONFIG, scope: "full", sprints: [first, last], ...input,
});
const single = (row, input) => snapshot({ scope: "sprint", included: [row], ...input });
const pdf = label => Buffer.from(new jsPDF().text(label, 10, 10).output("arraybuffer")).toString("base64");
const reason = "Reviewed corrected totals";

function setup() {
  const records = new Map([["developers", [developer, { ...developer, id: "other" }]]]);
  const env = {
    ADMIN_PASSKEY: "only-for-local-archive-tests-00000",
    AUTH_LIMITER: { limit: () => ({ success: true }) }, CONFIG: { get: () => null },
  };
  env.SHARED_STATE = fakeNamespace(SharedState, env, records);
  async function request(path, data, status, auth) {
    const response = await worker.fetch(new Request("https://test" + path, {
      method: "POST", body: JSON.stringify(data),
      headers: { "Content-Type": "application/json", "X-Passkey": auth ? env.ADMIN_PASSKEY : "" },
    }), env);
    const result = await response.json();
    assert.equal(response.status, status, result.message || result.error);
    return result;
  }
  const call = (action, data, status = 200, auth = true) => request("/archive", {
    developerId: developer.id, developerRevision: developer.revision, action, ...data,
  }, status, auth);
  const save = (snapshot, options = {}, status) => call("save", {
    snapshot, filename: "issued.pdf", pdf: pdf(crypto.randomUUID()), ...options,
  }, status);
  const decide = (action, reportIds, expectedRevision, reason, status) =>
    call(action, { reportIds, expectedRevision, reason }, status);
  const verify = sha256 => request("/reports/verify", { sha256 }, 200, false);
  return { call, save, decide, verify, records, storage: env.SHARED_STATE.get("global").ctx.storage };
}

test("atomic save, retry after lost response, and exact private multi-chunk downloads", async () => {
  const { call, save, verify, records, storage } = setup();
  await call("history", {}, 401, false);
  const original = pdf("x".repeat(550000));
  const sha256 = await fingerprint(new Blob([Buffer.from(original, "base64")]));
  const put = storage.put;
  storage.put = (key, value) => {
    if (typeof key === "object") throw new Error("quota");
    put(key, value);
  };
  await save(snapshot(), { pdf: original }, 503);
  assert.deepEqual(await verify(sha256), { verified: false });
  assert.equal((await call("history")).revision, 0);
  assert.equal(records.has("signing-private-v1"), false);
  storage.put = put;
  const issued = await save(snapshot(), { pdf: original });
  assert.equal(issued.duplicate, false);
  const retry = await save(snapshot(), { filename: "retry.pdf", expectedRevision: 0 });
  assert.deepEqual(retry, { ...issued, duplicate: true });
  assert.deepEqual(await verify(sha256), { verified: true });
  const { id } = issued;
  assert.equal(issued.filename, "issued-v1-" + id.slice(0, 8) + ".pdf");
  assert.deepEqual(await call("download", { reportId: id }), { id, pdf: original, sha256, filename: issued.filename, verified: true });
  await call("download", { reportId: id, developerId: "other" }, 404);
  const history = await call("history");
  assert.equal(history.reports.length, 1);
  assert.equal(history.reports[0].pdf, undefined);
  const chunks = [...records.values()].filter(value => value instanceof Uint8Array);
  assert.ok(chunks.length > 1 && chunks.every(c => c.length <= 500 * 1024));
  chunks[0][0] ^= 1;
  await call("download", { reportId: id }, 503);
});

test("reject stale profiles, forged scores, invalid originals, stale settings and mismatched holiday claims", async () => {
  const { call, save, records, decide } = setup();
  await call("history", { developerRevision: 2 }, 409);
  await save({ ...snapshot(), dailyRate: 99 }, {}, 400);
  await save(snapshot(), { filename: "../evil.pdf" }, 400);
  await save(snapshot(), { pdf: "QUJD" }, 400);
  const config = { ...DEFAULT_CONFIG, restrictedHolidayPool: [{ date: "2026-04-08" }] };
  const holiday = snapshot({ config, sprints: [{ ...first, restrictedHoliday: "2026-04-08" }, last] });
  await save(holiday, {}, 409);
  records.set("scoring", { value: config, revision: 1 });
  await save(holiday, {}, 409);
  records.set("rhLedger", { value: { "001": { 2026: { date: "2026-04-08" } } }, revision: 1 });
  await save(snapshot({ config }), {}, 409);
  const saved = await save(holiday);
  records.set("rhLedger", { value: {}, revision: 2 });
  await decide("confirm", [saved.id], 1, undefined, 409);
});

test("document versions reuse evidence, competing corrections require current comparison and reason", async () => {
  const { save, call, decide } = setup();
  const old = await save(snapshot());
  const updated = snapshot({ feedback: { goals: "Revised" } });
  const conflict = await save(updated);
  assert.equal(conflict.conflict, true);
  assert.equal(conflict.previous.id, old.id);
  await save(updated, { expectedRevision: 1 }, 400);
  const attempts = await Promise.all([updated, snapshot({ feedback: { goals: "Concurrent edit" } })]
    .map(async (snapshot, i) => save(snapshot, { expectedRevision: 1, reason }, i ? 409 : 200)));
  const { reports } = await call("history");
  assert.equal(reports[1].id, attempts[0].id);
  assert.equal(reports[1].version, 2);
  assert.deepEqual(reports[0].workIds, reports[1].workIds);
  await decide("confirm", [old.id], 1, undefined, 409);
  await decide("confirm", [old.id], 2);
  await decide("confirm", [reports[1].id], 3, undefined, 400);
  await decide("confirm", [reports[1].id], 3, reason);
  assert.deepEqual((await call("history")).official.map(o => o.reportIds), [[reports[1].id]]);
});

test("complete approved sets, review after correction, explicit replacement, withdrawal and dependent evidence", async () => {
  const { save, call, decide, verify, records } = setup();
  const a = await save(single(first)), b = await save(single(last));
  const full = await save(snapshot());
  await decide("confirm", [a.id, b.id], 3, undefined, 400);
  await decide("approve", [b.id], 3);
  await decide("confirm", [b.id], 4, undefined, 400);
  await decide("approve", [a.id], 4);
  await decide("confirm", [a.id, b.id], 5);
  const confirmation = (await call("history")).decisions.at(-1);
  assert.deepEqual(records.get("snapshot:" + confirmation.resultId).snapshot.summary, snapshot().summary);
  const changed = await save(single({ ...first, completedHours: "12" }), { expectedRevision: 6, reason });
  assert.ok(!(await call("history")).official[0].needsReview);
  await decide("approve", [changed.id], 7, undefined, 400);
  await decide("approve", [changed.id], 7, reason);
  const flagged = (await call("history")).official[0];
  assert.equal(flagged.needsReview, true);
  assert.deepEqual(flagged.snapshot.summary, snapshot().summary);
  await decide("confirm", [a.id, b.id], 8, reason, 400);
  await decide("confirm", [changed.id, b.id], 8, reason);
  await decide("withdraw", [b.id], 9, "", 400);
  await decide("withdraw", [b.id], 9, reason);
  const history = await call("history");
  assert.deepEqual(history.official, []);
  assert.deepEqual(history.approved, [changed.id]);
  assert.equal(history.decisions.at(-1).reason, reason);
  assert.equal(history.reports.find(r => r.id === full.id).withdrawn, true);
  await call("download", { reportId: full.id }, 409);
  await save(single(last), {}, 409);
  assert.deepEqual(await verify(b.sha256), { verified: true });
});

test("draft, progress, old plan and overlapping periods cannot bypass official confirmation", async () => {
  const { save, decide, call } = setup();
  const unlocked = { ...first, locked: false };
  await save(single(unlocked), {}, 400);
  await save(snapshot({ scope: "progress", sprints: [first, { ...last, locked: false }] }), {}, 400);
  const draft = await save(snapshot({ sprints: [unlocked, last] }));
  await decide("confirm", [draft.id], 1, undefined, 400);
  const progress = await save(snapshot({ scope: "progress" }));
  await decide("confirm", [progress.id], 2, undefined, 400);
  const full = await save(snapshot(), { expectedRevision: 2, reason });
  await decide("confirm", [full.id], 3);
  const next = single(first, { dailyCapacity: 8 });
  assert.equal((await save(next)).conflict, true);
  await save(next, { expectedRevision: 4, reason });
  assert.equal((await call("history")).reports.at(-1).planVersion, 2);
  await decide("confirm", [full.id], 5, reason, 409);
  const overlapping = await save(snapshot({ quarterEnd: first.endDate, sprints: [first] }));
  await decide("confirm", [overlapping.id], 6, reason, 409);
});

test("a mixed set cannot bypass profile revision checks by selecting fresh evidence first", async () => {
  const { records, save, decide, call } = setup();
  const a = await save(single(first));
  await decide("approve", [a.id], 1);
  const updated = { ...developer, revision: 2, designation: "Senior engineer" };
  records.set("developers", [updated]);
  const b = await save(single(last, { developer: updated }), { developerRevision: 2 });
  await call("approve", { reportIds: [b.id], expectedRevision: 3, developerRevision: 2 });
  const result = await call("confirm", {
    reportIds: [b.id, a.id], expectedRevision: 4, developerRevision: 2,
  }, 409);
  assert.match(result.message, /reissue/i);
});
