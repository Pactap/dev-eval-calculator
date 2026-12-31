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

function setup(legacyScoring = null) {
  const records = new Map([["developers", [developer, { ...developer, id: "other" }]]]);
  const env = {
    ADMIN_PASSKEY: "only-for-local-archive-tests-00000",
    ALLOWED_ORIGINS: "https://example.test",
    AUTH_LIMITER: { limit: () => ({ success: true }) }, CONFIG: { get: key => key === "scoring" ? legacyScoring : null },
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
  return { call, save, decide, verify, request, records, storage: env.SHARED_STATE.get("global").ctx.storage };
}

test("QR verification is private, bound to one signed PDF and atomic with the archive", async () => {
  const { request, save, storage, records } = setup();
  const verify = (data, status = 200) => request("/reports/verify", data, status, false);
  const reportId = "ABC1".repeat(8), other = "B".repeat(32);
  const issue = (id, url = "https://example.test/#verify/" + id) => {
    const doc = new jsPDF({ compress: true }).setFileId(id);
    doc.textWithLink("Verify", 12, 12, { url });
    return { reviewedRevision: 0, verificationId: id, pdf: Buffer.from(doc.output("arraybuffer")).toString("base64") };
  };
  for (const data of [{reportId: "abc"}, {reportId, extra: 0}, {reportId, sha256: null}]) await verify(data, 400);
  await save(snapshot(), { ...issue(reportId), verificationId: other }, 400);
  await save(snapshot(), { ...issue(reportId), reviewedRevision: undefined }, 409);
  await save(snapshot(), { pdf: issue(reportId).pdf }, 400);
  await save(snapshot(), issue(reportId, "https://other.test/#verify/" + reportId), 400);
  await save(snapshot(), issue(reportId, "blob:https://example.test/file#verify/" + reportId), 400);
  await save(snapshot(), issue(reportId, "https://example.test/#verify/" + other), 400);
  const text = new jsPDF().setFileId(reportId).text("#verify/" + reportId, 10, 10);
  await save(snapshot(), { reviewedRevision: 0, verificationId: reportId, pdf: btoa(text.output()) }, 400);
  const legacy = await setup().save(snapshot(), { pdf: issue(other, "https://example.test/#verify").pdf });
  assert.equal(legacy.verified, true);
  const put = storage.put;
  storage.put = () => { throw new Error("quota"); };
  await save(snapshot(), issue(reportId), 503);
  storage.put = put;
  assert.deepEqual(await verify({ reportId }), { verified: false });
  const original = await save(snapshot(), issue(reportId));
  assert.equal(original.verificationId, reportId);
  assert.deepEqual(await verify({ reportId }), { verified: true });
  assert.deepEqual(await verify({ reportId, sha256: original.sha256 }), { verified: true });
  assert.equal((await save(snapshot(), { ...issue(other), reviewedRevision: 1 })).duplicate, true);
  assert.deepEqual(await verify({ reportId: other }), { verified: false });
  await save(single(first), { ...issue(reportId), reviewedRevision: 1 }, 409);
  const second = await save(single(first), { ...issue(other), reviewedRevision: 1 });
  assert.deepEqual(await verify({ reportId, sha256: second.sha256 }), { verified: false });
  records.delete("pdf:" + original.sha256);
  await verify({ reportId }, 503);
});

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
  await save(snapshot(), { pdf: btoa("%PDF-1.3\n%%EOF") }, 400);
  await save(snapshot(), { pdf: btoa(atob(pdf("broken")).replace(/startxref\n\d+/, "startxref\n0")) }, 400);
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

test("invalid legacy scoring stays unimported and missing snapshots block incomplete comparisons", async () => {
  const invalid = setup('{"unknown":true}');
  await invalid.save(snapshot(), {}, 503);
  assert.equal(invalid.records.has("scoring"), false);
  const { save, call, records } = setup();
  const issued = await save(snapshot());
  records.delete("snapshot:" + issued.id);
  await call("period", { quarterStart: first.startDate, quarterEnd: last.endDate }, 503);
  await save(snapshot(), {}, 503);
});

test("a three-year report with a shared holiday calendar fits the archive and can be confirmed", async t => {
  t.mock.timers.enable({ apis: ["Date"], now: Date.parse("2027-01-01T00:00:00Z") });
  const day = n => new Date(Date.UTC(2024, 0, n + 1)).toISOString().slice(0, 10);
  const config = { ...DEFAULT_CONFIG, holidays: Array.from({ length: 90 }, (_, i) => day(i * 12)) };
  const { save, decide, call, records } = setup(JSON.stringify(config));
  const person = { ...developer, doj: day(0), intervals: [{ start: day(0), end: null }] };
  records.set("developers", [person]);
  const sprints = Array.from({ length: 79 }, (_, i) => ({
    ...first, number: i + 1, startDate: day(14 * i), endDate: day(Math.min(14 * i + 13, 1095)),
  }));
  const report = snapshot({ developer: person, quarterStart: day(0), quarterEnd: day(1095), config, sprints });
  const issued = await save(report);
  await decide("confirm", [issued.id], 1);
  assert.deepEqual((await call("history")).official[0].snapshot, report);
});

test("withdrawing a full report blocks its retry but preserves matching progress and sprint originals", async () => {
  const { save, decide, call, verify } = setup();
  const full = snapshot();
  const progress = snapshot({ scope: "progress", included: [first] });
  const sprint = single(first);
  const original = await save(full);
  const partial = await save(progress);
  const individual = await save(sprint);
  await decide("confirm", [original.id], 3);
  assert.equal((await save(full)).id, original.id);
  await decide("withdraw", [original.id], 4, reason);
  assert.match((await save(full, {}, 409)).message, /version was withdrawn/);
  await call("download", { reportId: original.id }, 409);
  assert.deepEqual(await verify(original.sha256), { verified: true });
  assert.equal((await save(progress)).id, partial.id);
  assert.equal((await save(sprint)).id, individual.id);
  const history = await call("history");
  assert.equal(history.reports.length, 3);
  assert.deepEqual(history.official, []);
  const updated = snapshot({ feedback: { observations: "Corrected feedback" } });
  assert.equal((await save(updated)).conflict, true);
  await save(updated, { expectedRevision: history.revision, reason });
  const corrected = await call("history");
  assert.equal(corrected.reports.at(-1).version, 2);
  assert.deepEqual(corrected.official, []);
});

test("withdrawn sprint work blocks all affected versions before requesting a reason", async () => {
  const { save, decide, call } = setup();
  const sprint = await save(single(first));
  await save(snapshot());
  await save(snapshot({ scope: "progress", included: [first] }));
  await decide("withdraw", [sprint.id], 3, reason);
  const feedback = { goals: "Changed notes only" };
  for (const candidate of [single(first), snapshot(), snapshot({ scope: "progress", included: [first] }),
    single(first, { feedback }), snapshot({ feedback }),
    snapshot({ scope: "progress", included: [first], feedback })]) {
    const result = await save(candidate, { reviewedRevision: 4 }, 409);
    assert.match(result.message, /withdrawn sprint.*feedback/i);
  }
  assert.equal((await call("history")).revision, 4);
  const updated = single({ ...first, completedHours: "23" }, { feedback });
  assert.equal((await save(updated)).conflict, true);
  await save(updated, { expectedRevision: 4, reason });
});

test("visible feedback controls duplicate detection without rewriting earlier approvals or originals", async () => {
  const { save, call, decide, records } = setup();
  const old = await save(snapshot({ feedback: { observations: "  ", goals: "\r\n" } }));
  const stored = records.get("snapshot:" + old.id).snapshot;
  assert.deepEqual(stored.feedback, { observations: "", goals: "" });
  stored.feedback = { observations: "\t", goals: " \n" }; // Before feedback normalization.
  await decide("confirm", [old.id], 1);
  assert.equal((await save(snapshot())).id, old.id);
  const notes = snapshot({ feedback: { goals: "  Plan\r\n\r\n\r\nReview  " } });
  assert.equal((await save(notes)).conflict, true);
  const next = await save(notes, { expectedRevision: 2, reason });
  assert.equal((await save(snapshot({ feedback: { goals: "Plan\n\nReview" } }))).id, next.id);
  const history = await call("history");
  assert.equal(history.reports.length, 2);
  assert.deepEqual(history.official[0].snapshot.feedback, { observations: "\t", goals: " \n" });
  assert.equal((await call("download", { reportId: old.id })).pdf, old.pdf);
});

test("invisible differences in older versions cannot hide an active original or revive a withdrawn one", async () => {
  const { save, decide, records } = setup();
  const firstCopy = await save(snapshot());
  const secondCopy = await save(snapshot({ feedback: { goals: "Legacy note" } }), { expectedRevision: 1, reason });
  records.get("snapshot:" + secondCopy.id).snapshot.feedback.goals = " ";
  await decide("withdraw", [firstCopy.id], 2, reason);
  assert.equal((await save(snapshot())).id, secondCopy.id);
  await decide("withdraw", [secondCopy.id], 3, reason);
  await save(snapshot(), {}, 409);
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

test("restoring an earlier plan requires review and issues a confirmable current version", async () => {
  const { save, call, decide } = setup();
  const original = await save(snapshot());
  const changed = await save(snapshot({ dailyCapacity: 7 }), { expectedRevision: 1, reason });
  const comparison = await save(snapshot());
  assert.equal(comparison.previous.id, changed.id);
  await save(snapshot(), { expectedRevision: 2 }, 400);
  const restored = await save(snapshot(), { expectedRevision: 2, reason });
  assert.notEqual(restored.id, original.id);
  assert.equal((await save(snapshot())).id, restored.id);
  await decide("confirm", [restored.id], 3);
  const { reports } = await call("history");
  assert.deepEqual(reports.map(r => r.planVersion), [1, 2, 3]);
  assert.deepEqual(reports[0].workIds, reports[2].workIds);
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

test("numeric forms share duplicates and withdrawal links, while an explicit zero differs from a blank", async () => {
  const { save, decide, call } = setup();
  const row = { ...first, assignedTickets: "03", closedTickets: "2.0", reopenedTickets: "0" };
  const sprint = await save(single(row));
  const equivalent = { ...row, completedHours: 24, assignedTickets: 3, closedTickets: 2, reopenedTickets: 0 };
  assert.equal((await save(single(equivalent))).id, sprint.id);
  const full = await save(snapshot({ sprints: [{ ...equivalent, completedHours: "24.0" }, last] }));
  const zero = await save(single({ ...equivalent, collaborationHours: 0 }), { expectedRevision: 2, reason });
  await decide("approve", [sprint.id], 3);
  await decide("confirm", [full.id], 4);
  await decide("withdraw", [sprint.id], 5, reason);
  const history = await call("history");
  assert.deepEqual(history.official, []);
  assert.deepEqual(history.reports.filter(r => !r.withdrawn).map(r => r.id), [zero.id]);
  await save(snapshot({ sprints: [equivalent, last], feedback: { goals: "Another copy" } }),
    { expectedRevision: 6, reason }, 409);
});

test("legacy aliases reconcile before or after withdrawal without changing original evidence", async () => {
  for (const alreadyWithdrawn of [false, true]) {
    const { save, decide, call, records } = setup();
    const sprint = await save(single(first));
    const full = await save(snapshot({ sprints: [{ ...first, completedHours: "24.0" }, last] }));
    await decide("confirm", [full.id], 2);
    const state = records.get("archive:dev");
    state.reports = state.reports.map(({ period, slot, workIds, ...legacy }) => legacy);
    const key = "snapshot:" + full.id;
    records.get(key).workIds[0] = full.id + "/0";
    const original = structuredClone(records.get(key));
    if (alreadyWithdrawn) state.reports[0].withdrawn = true;
    else await decide("withdraw", [sprint.id], 3, reason);
    await call("download", { reportId: full.id }, 409);
    const { reports, official } = await call("history");
    assert.deepEqual(official, []);
    assert.equal(reports[0].workIds[0], reports[1].workIds[0]);
    assert.ok(reports.every(r => r.withdrawn));
    assert.deepEqual(records.get(key), original);
  }
});

test("only an eligibility change at midnight in India versions an otherwise identical forecast", async t => {
  t.mock.timers.enable({ apis: ["Date"], now: Date.parse("2026-04-10T18:29:00Z") });
  const { save } = setup();
  const draft = snapshot({ sprints: [first, { ...last, locked: false }] });
  const before = await save(draft);
  t.mock.timers.tick(60_000);
  const comparison = await save(draft);
  assert.equal(comparison.previous.id, before.id);
  const updated = await save(draft, { expectedRevision: comparison.revision, reason });
  assert.notEqual(updated.id, before.id);
  t.mock.timers.tick(86400000);
  assert.equal((await save(draft)).id, updated.id);
});

test("label and number revisions preserve approvals until dates or capacity change", async () => {
  for (const change of [{ dailyCapacity: 8 }, { sprints: [first, { ...last, startDate: "2026-04-13" }] }]) {
    const { save, decide, call } = setup();
    const a = await save(single(first));
    await decide("approve", [a.id], 1);
    const renumbered = { ...last, number: 9 };
    const b = await save(single(renumbered, { quarterLabel: "Corrected", sprints: [first, renumbered] }));
    await decide("approve", [b.id], 3);
    const { reports, approved } = await call("history");
    assert.deepEqual(approved, [a.id, b.id]);
    assert.equal(reports[0].snapshot.plan.quarterLabel, "Q1");
    assert.equal(reports[1].planVersion, 1);
    await decide("confirm", [a.id, b.id], 4);
    await save(single(first, change), { expectedRevision: 5, reason });
    assert.deepEqual((await call("history")).approved, []);
  }
});

test("history follows holiday usage through an employee ID correction and keeps the printed ID", async () => {
  const { save, call, decide, request, records } = setup();
  const date = "2026-04-08";
  const config = { ...DEFAULT_CONFIG, restrictedHolidayPool: [{ date }] };
  records.set("developers", [{ ...developer, aliases: [] }]);
  records.set("scoring", { value: config, revision: 1 });
  records.set("rhLedger", { value: { "001": { 2026: { date } } }, revision: 1 });
  const report = await save(snapshot({ config, sprints: [{ ...first, restrictedHoliday: date }, last] }));
  await decide("confirm", [report.id], 1);
  await request("/developers", {
    id: developer.id, action: "edit", revision: 1, reviewed: true, reason, effectiveDate: first.startDate,
    profile: { ...developer, empId: "003", email: "developer@example.test" },
  }, 200, true);
  const history = () => call("history", { developerRevision: 2 });
  const [official] = (await history()).official;
  assert.equal(official.needsReview, false);
  assert.equal(official.snapshot.developer.empId, "001");
  records.set("rhLedger", { value: {}, revision: 3 });
  assert.equal((await history()).official[0].needsReview, true);
});

test("a Sunday can be shared, but the same working day cannot be credited twice", async () => {
  const { save, decide, call } = setup();
  const sunday = "2026-04-12";
  const prior = await save(single(first, { quarterEnd: sunday, sprints: [first] }));
  await decide("approve", [prior.id], 1);
  await decide("confirm", [prior.id], 2);
  const later = quarterStart => snapshot({ quarterStart, sprints: [{ ...last, startDate: quarterStart }] });
  const shared = await save(later(first.endDate));
  await decide("confirm", [shared.id], 4, reason, 409);
  const allowed = await save(later(sunday));
  await decide("confirm", [allowed.id], 5);
  assert.equal((await call("history")).official.length, 2);
});

test("period preflight is private, exact and guards saves against stale comparisons", async () => {
  const { call, save } = setup();
  const dates = { quarterStart: first.startDate, quarterEnd: last.endDate };
  await call("period", dates, 401, false);
  await call("period", { ...dates, developerRevision: 2 }, 409);
  await call("period", { ...dates, quarterEnd: "2026-02-31" }, 400);
  await save(snapshot({ quarterEnd: first.endDate, sprints: [first] }));
  assert.deepEqual(await call("period", dates), { revision: 1, reports: [], qrRegistration: true });
  await save(single(first), { reviewedRevision: 1 });
  const { revision, reports } = await call("period", dates);
  assert.deepEqual(reports, (await call("history")).reports.slice(1));
  assert.ok(reports[0].snapshot && !reports[0].pdf);
  await save(single(last));
  await call("period", { ...dates, expectedRevision: revision }, 409);
  await save(snapshot(), { reviewedRevision: revision }, 409);
  const fresh = await call("period", dates);
  assert.equal((await save(snapshot(), { reviewedRevision: fresh.revision })).duplicate, false);
});

test("routine writes only read snapshots in the affected period", async t => {
  for (const count of [1, 499]) {
    const { save, decide, records, storage } = setup();
    const prior = await save(snapshot({ quarterEnd: first.endDate, sprints: [first] }));
    const state = records.get("archive:dev");
    const original = records.get("snapshot:" + prior.id);
    for (let i = 1; i < count; i++) {
      const id = crypto.randomUUID();
      state.reports.push({ ...state.reports[0], id, version: i + 1 });
      const copy = structuredClone(original);
      copy.snapshot.feedback.goals = String(i);
      state.bytes += Buffer.byteLength(JSON.stringify(copy));
      records.set("snapshot:" + id, copy);
    }
    state.revision = count;
    const get = storage.get;
    const reads = [];
    storage.get = keys => {
      reads.push(...[keys].flat().filter(key => key.startsWith("snapshot:")));
      return get(keys);
    };
    const start = performance.now();
    const next = await save(snapshot());
    const savedAt = performance.now();
    await decide("confirm", [next.id], count + 1);
    const end = performance.now();
    t.diagnostic(`Prior reports ${count}, snapshot reads ${reads.length}, save ${(savedAt - start).toFixed(1)} ms, confirm ${(end - savedAt).toFixed(1)} ms`);
    assert.deepEqual(reads, ["snapshot:" + next.id]);
  }
});
