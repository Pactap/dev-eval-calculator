// Model one Cloudflare namespace per test environment, including the input gate.
export function fakeNamespace(SharedState, env) {
  const records = new Map();
  let queue = Promise.resolve();
  const instance = new SharedState({
    storage: {
      get(key) { return structuredClone(records.get(key)); },
      put(key, record) { records.set(key, structuredClone(record)); },
    },
    blockConcurrencyWhile(fn) {
      const result = queue.then(fn);
      queue = result.catch(() => {});
      return result;
    },
  }, env);
  return {
    idFromName: name => name,
    get: id => id === "global" ? instance : undefined,
  };
}
