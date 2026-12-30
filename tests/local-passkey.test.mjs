import test from "node:test";
import assert from "node:assert/strict";
import { createLocalPasskey, hasLocalPasskey, verifyLocalPasskey } from "../src/localPasskey.js";

function mockStorage(t) {
  const original = Object.getOwnPropertyDescriptor(globalThis, "localStorage");
  const data = new Map();
  const storage = {
    getItem: key => data.get(key) ?? null,
    setItem: (key, value) => data.set(key, value),
  };
  Object.defineProperty(globalThis, "localStorage", { configurable: true, value: storage });
  t.after(() => {
    if (original) Object.defineProperty(globalThis, "localStorage", original);
    else delete globalThis.localStorage;
  });
  return data;
}

test("local setup stores a salted verifier and cannot replace an existing passphrase", async t => {
  const data = mockStorage(t);
  const key = "a local test phrase";
  assert.equal(hasLocalPasskey(), false);
  assert.equal(await verifyLocalPasskey(key), false);
  await assert.rejects(createLocalPasskey("  "), /Enter/);
  await createLocalPasskey(key);
  assert.equal(hasLocalPasskey(), true);
  const saved = data.get("devEvalAdmin.v1");
  assert.equal(atob(saved).includes(key), false);
  await assert.rejects(createLocalPasskey("replacement"), /already exists/);
  assert.equal(await verifyLocalPasskey(key), true);
  assert.equal(await verifyLocalPasskey("wrong"), false);
  data.clear();
  await createLocalPasskey(key);
  assert.notEqual(data.get("devEvalAdmin.v1"), saved);
});

test("a damaged record or blocked storage keeps local editing locked", async t => {
  const data = mockStorage(t);
  data.set("devEvalAdmin.v1", "broken");
  assert.throws(hasLocalPasskey, /damaged/);
  await assert.rejects(verifyLocalPasskey("wrong"), /damaged/);
  await assert.rejects(createLocalPasskey("replacement"), /damaged/);
  assert.equal(data.get("devEvalAdmin.v1"), "broken");
  data.clear();
  localStorage.setItem = () => { throw new Error("out of space"); };
  await assert.rejects(createLocalPasskey("a local test phrase"), /Could not save/);
  assert.equal(hasLocalPasskey(), false);
  localStorage.getItem = () => { throw new Error("denied"); };
  assert.throws(hasLocalPasskey, /browser storage/);
  await assert.rejects(verifyLocalPasskey("wrong"), /browser storage/);
});
