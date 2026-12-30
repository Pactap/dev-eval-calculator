import test from "node:test";
import assert from "node:assert/strict";
import { createAuthority, forward } from "./storage.js";
import { fakeNamespace } from "./storage.fake.mjs";

const SharedState = createAuthority((operation, env, store) => operation(store));
function setup(get) {
  const env = { CONFIG: { get } };
  env.SHARED_STATE = fakeNamespace(SharedState, env);
  return env;
}

test("each document migrates once, including missing keys, across restarts", async () => {
  const keys = [];
  const env = setup(key => {
    keys.push(key);
    return key === "scoring" ? '{"weight":4}' : null;
  });
  const config = store => store.read("scoring");
  const ledger = store => store.read("rhLedger");
  assert.deepEqual(await forward(config, env), { value: { weight: 4 }, etag: '"0"' });
  assert.deepEqual(keys, ["scoring"]);
  assert.deepEqual(await forward(ledger, env), { value: {}, etag: '"0"' });
  const restarted = new SharedState(env.SHARED_STATE.get("global").ctx, env);
  assert.deepEqual(await restarted.fetch(config), { value: { weight: 4 }, etag: '"0"' });
  assert.deepEqual(await restarted.fetch(ledger), { value: {}, etag: '"0"' });
  assert.deepEqual(keys, ["scoring", "rhLedger"]);
});

test("failed or invalid legacy reads never seed the document", async () => {
  const env = setup(() => { throw new Error("offline"); });
  const read = store => store.read("rhLedger", value => value?.valid);
  await assert.rejects(forward(read, env), /offline/);
  env.CONFIG.get = () => "{";
  await assert.rejects(forward(read, env), SyntaxError);
  env.CONFIG.get = () => "[]";
  await assert.rejects(forward(read, env), /Invalid stored document/);
  env.CONFIG.get = () => '{"valid":true}';
  assert.deepEqual(await forward(read, env), { value: { valid: true }, etag: '"0"' });
});

test("concurrent updates serialize from initial migration through revision assignment", async () => {
  let imports = 0;
  const env = setup(() => { imports++; return null; });
  const increment = async store => {
    const { value } = await store.read("scoring");
    return store.write("scoring", (value ?? 0) + 1);
  };
  const versions = await Promise.all([forward(increment, env), forward(increment, env)]);
  assert.deepEqual(versions, ['"1"', '"2"']);
  assert.deepEqual(await forward(store => store.read("scoring"), env), { value: 2, etag: '"2"' });
  assert.equal(imports, 1);
});

test("failed writes leave the value and its revision intact", async () => {
  const env = setup(() => null);
  const read = store => store.read("rhLedger");
  const before = await forward(read, env);
  env.SHARED_STATE.get("global").ctx.storage.put = () => { throw new Error("offline"); };
  await assert.rejects(forward(async store => {
    const { value } = await read(store);
    value.a = {};
    await store.write("rhLedger", value);
  }, env), /offline/);
  assert.deepEqual(await forward(read, env), before);
});
