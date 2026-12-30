import test from "node:test";
import assert from "node:assert/strict";
import worker, { SharedState } from "./worker.js";
import { fakeNamespace } from "./storage.fake.mjs";

const profile = {
  firstName: "Asha", lastName: "Rao", empId: "abs-001", email: "asha+1@example.com",
  designation: "Developer", doj: "2024-02-29",
};
const create = { action: "create", profile };
const reason = "Verified with HR";
const edit = developer => ({
  id: developer.id, revision: developer.revision, action: "edit", effectiveDate: "2025-01-01",
});
const claim = developer => ({
  developerId: developer.id, developerRevision: developer.revision,
  devKey: "abs001", year: "2025", entry: { date: "2025-01-15", empId: "ABS001" },
});
function setup(ledger = {}) {
  const env = {
    ADMIN_PASSKEY: "synthetic-admin-credential-for-tests",
    AUTH_LIMITER: { limit: () => ({ success: true }) },
    CONFIG: { get: key => key === "rhLedger" ? JSON.stringify(ledger) : null },
  };
  env.SHARED_STATE = fakeNamespace(SharedState, env);
  const call = async (body, status = 200, path = "/developers", key = env.ADMIN_PASSKEY, method = body ? "POST" : "GET") => {
    const response = await worker.fetch(new Request("https://example.test" + path, {
      method, body: JSON.stringify(body),
      headers: { "X-Passkey": key, "Content-Type": "application/json", "If-Match": '"0"' },
    }), env);
    const data = await response.json();
    assert.equal(response.status, status, JSON.stringify(data));
    if (status === 409 || status === 400) assert.ok(data.message);
    return data;
  };
  return { call, storage: env.SHARED_STATE.get("global").ctx.storage };
}

test("private directory requires Admin and keeps profile fields out of public settings", async () => {
  const { call } = setup();
  await call(undefined, 401, "/developers", "");
  await call(create, 401, "/developers", "");
  assert.deepEqual(await call(), { developers: [] });
  await call(create);
  assert.equal(await call(undefined, 200, "/config", ""), null);
});

test("reject invalid identities before normalizing and preserve mononyms and pending hires", async () => {
  const { call } = setup();
  for (const fields of [{ empId: 12 }, { empId: "Aα1" }, { empId: "A​1" }, { empId: "--" },
    { email: "bad" }, { lastName: "" }, { designation: " " }, { doj: "2025-02-29" }]) {
    await call({ ...create, profile: { ...profile, ...fields } }, 400);
  }
  const { developer } = await call({ ...create, profile: { ...profile, firstName: "अनया", lastName: "", mononym: true, doj: "2099-01-01" } });
  assert.equal(developer.firstName, "अनया");
  assert.equal(developer.pending, true);
  await call(claim(developer), 409, "/rh/claim");
});

test("canonical collisions, duplicate active email, same-name review and concurrent edits", async () => {
  const { call } = setup();
  const { developer } = await call(create);
  assert.equal(developer.empId, "ABS001");
  const second = { ...profile, email: "second@example.com", empId: "ABS1" };
  await call({ ...create, reviewed: true, profile: { ...second, empId: "abs 001" } }, 409);
  await call({ ...create, reviewed: true, profile: { ...second, email: profile.email.toUpperCase() } }, 409);
  await call({ ...create, profile: second }, 409);
  const other = await call({ ...create, profile: second, reviewed: true });
  assert.notEqual(other.developer.id, developer.id);
  const update = { ...edit(developer), profile: { ...profile, designation: "Lead" } };
  await Promise.all([call(update), call(update, 409)]);
  const [current] = (await call()).developers;
  assert.equal(current.revision, 2);
  assert.equal(current.history[0].profile.designation, "Developer");
  assert.equal(current.history[1].effectiveDate, update.effectiveDate);
});

test("reviewed ID remap preserves quota atomically, reserving inactive and retired IDs", async () => {
  const { call, storage } = setup();
  const { developer } = await call(create);
  const slot = claim(developer);
  await call({ ...slot, developerId: "wrong" }, 409, "/rh/claim");
  await call(slot, 200, "/rh/claim");
  const correction = { ...edit(developer), profile: { ...profile, empId: "B1" }, reason };
  await call(correction, 400);
  const save = storage.put;
  storage.put = () => { throw new Error("disk full"); };
  await call({ ...correction, reviewed: true }, 503);
  storage.put = save;
  assert.equal((await call()).developers[0].empId, "ABS001");
  assert.ok((await call(undefined, 200, "/rh")).ledger.abs001);
  const moved = await call({ ...correction, reviewed: true });
  assert.equal(moved.developer.id, developer.id);
  assert.deepEqual(moved.ledger, { b1: { 2025: { ...slot.entry, empId: "B1" } } });
  assert.equal(moved.ledgerTag, '"2"');
  await call(slot, 409, "/rh/claim");
  const { developer: inactive } = await call({ ...edit(moved.developer), action: "deactivate", reason });
  assert.deepEqual(inactive.intervals, developer.intervals);
  for (const empId of ["ABS001", "B1"]) {
    await call({ ...create, reviewed: true, profile: { ...profile, empId } }, 409);
  }
  const restored = await call({ ...edit(inactive), action: "reactivate", reason });
  assert.deepEqual(restored.developer.intervals, developer.intervals);
});

test("ending employment closes a service interval and rehire keeps same-year leave", async () => {
  const { call } = setup();
  const { developer } = await call(create);
  await call(claim(developer), 200, "/rh/claim");
  const departure = { ...edit(developer), action: "deactivate", effectiveDate: "2025-02-01", reason, endEmployment: true };
  const { developer: left } = await call(departure);
  const rehire = { ...edit(left), action: "reactivate", reason };
  await call(rehire, 400);
  const { developer: back } = await call({ ...rehire, effectiveDate: "2025-05-01" });
  assert.deepEqual(back.intervals, [
    { start: profile.doj, end: departure.effectiveDate }, { start: "2025-05-01", end: null },
  ]);
  assert.equal(back.id, developer.id);
  await call({ ...claim(back), entry: { date: "2025-05-10", empId: back.empId } }, 409, "/rh/claim");
});

test("legacy leave requires explicit review and conflicting identities cannot be attached or imported", async () => {
  const row = { date: "2025-01-15" };
  const { call } = setup({ abs001: { 2025: row } });
  await call(create, 409);
  const reviewed = { ...create, reviewed: true, reason, reviewedUsage: { 2025: row } };
  await call({ ...reviewed, reviewedUsage: {} }, 409);
  const result = await call(reviewed);
  assert.equal(result.ledger.abs001[2025].empId, "ABS001");
  const mismatch = { abs001: { 2025: { ...row, empId: "OTHER" } } };
  await setup(mismatch).call(reviewed, 409);
  const fresh = setup();
  const { developer } = await fresh.call(create);
  await fresh.call({ ...edit(developer), profile: { ...profile, empId: "NEW" }, reviewed: true, reason });
  await fresh.call({ abs001: { 2025: { ...row, empId: "ABS001" } } }, 409, "/rh", undefined, "PUT");
});
