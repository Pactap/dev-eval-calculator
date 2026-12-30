import { signFingerprint, verifyFingerprint } from "../src/reportSignatures.js";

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

    async write(key, value, related = {}) {
      const { storage } = this.ctx;
      const { revision } = await storage.get(key);
      await storage.put({ ...related, [key]: { value, revision: revision + 1 } });
      return `"${revision + 1}"`;
    }

    async report(digest, archive) {
      const { storage } = this.ctx;
      const id = "pdf:" + digest;
      let signature = await storage.get(id);
      if (!signature && !archive) return false;
      // workerd cannot persist CryptoKey objects. Keep the signing JWK inside this object.
      const algorithm = { name: "ECDSA", namedCurve: "P-256" };
      let publicKey = await storage.get("signing-public-v1");
      if (signature && !publicKey) throw new Error("Incomplete report registry");
      if (!signature) {
        let key;
        const jwk = await storage.get("signing-private-v1");
        if (Boolean(jwk) !== Boolean(publicKey)) throw new Error("Incomplete report key pair");
        if (publicKey) {
          key = await crypto.subtle.importKey("jwk", jwk, algorithm, false, ["sign"]);
        } else {
          const pair = await crypto.subtle.generateKey(algorithm, true, ["sign", "verify"]);
          key = pair.privateKey;
          publicKey = await crypto.subtle.exportKey("jwk", pair.publicKey);
          archive["signing-private-v1"] = await crypto.subtle.exportKey("jwk", key);
          archive["signing-public-v1"] = publicKey;
        }
        signature = await signFingerprint(digest, key);
        archive[id] = signature;
      }
      const verified = await verifyFingerprint(digest, signature, publicKey);
      // One multi-key put commits the original, snapshot, index and signature together.
      if (verified && archive) await storage.put(archive);
      return verified;
    }
  };
}
