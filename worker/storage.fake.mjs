// Model one Cloudflare namespace per test environment, including the input gate.
export function fakeNamespace(SharedState, env, records = new Map()) {
  let queue = Promise.resolve();
  const instance = new SharedState({
    storage: {
      get(key) {
        return structuredClone(Array.isArray(key)
          ? new Map(key.filter(id => records.has(id)).map(id => [id, records.get(id)]))
          : records.get(key));
      },
      put(key, record) {
        const entries = typeof key === "string" ? { [key]: record } : key;
        for (const [id, value] of Object.entries(structuredClone(entries))) records.set(id, value);
      },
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
