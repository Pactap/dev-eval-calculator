export const DOCUMENT_LIMIT = 1024 * 1024;

export function forward(request, env) {
  const namespace = env.SHARED_STATE;
  return namespace.get(namespace.idFromName("global")).fetch(request);
}

export function createAuthority(handleRequest) {
  return class SharedState {
    constructor(ctx, env) {
      this.ctx = ctx;
      this.env = env;
    }

    fetch(request) {
      // Keep the legacy KV read, precondition checks and write in one critical section.
      return this.ctx.blockConcurrencyWhile(() => handleRequest(request, this.env, this));
    }

    async read(key, validate) {
      const { storage } = this.ctx;
      const stored = await storage.get(key);
      let record = stored;
      if (stored === undefined) {
        const raw = await this.env.CONFIG.get(key);
        if (raw !== null && new TextEncoder().encode(raw).length > DOCUMENT_LIMIT) {
          throw new Error("Legacy document too large");
        }
        const value = raw === null ? (key === "scoring" ? null : {}) : JSON.parse(raw);
        record = { value, revision: 0 };
      }
      if (validate && !validate(record.value)) throw new Error("Invalid stored document");
      // Persist even an absent legacy key so a later restart never reimports it.
      if (stored === undefined) await storage.put(key, record);
      return { value: record.value, etag: `"${record.revision}"` };
    }

    async write(key, value) {
      const { storage } = this.ctx;
      const { revision } = await storage.get(key);
      await storage.put(key, { value, revision: revision + 1 });
      return `"${revision + 1}"`;
    }
  };
}
