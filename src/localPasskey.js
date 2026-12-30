// This browser-only editing lock is separate from the shared admin credential.
const STORAGE_KEY = "devEvalAdmin.v1";
const SALT_BYTES = 16;

function readRecord() {
  let saved;
  try {
    saved = localStorage.getItem(STORAGE_KEY);
  } catch {
    throw new Error("Allow browser storage to use local admin editing.");
  }
  if (saved === null) return null;
  try {
    const record = Uint8Array.from(atob(saved), c => c.charCodeAt(0));
    if (record.length === SALT_BYTES + 32) return record;
  } catch { /* Invalid base64 is a damaged record, not first use. */ }
  throw new Error("The saved local passphrase record is damaged.");
}

async function derive(key, salt) {
  const material = await crypto.subtle.importKey(
    "raw", new TextEncoder().encode(key), "PBKDF2", false, ["deriveBits"],
  );
  const bits = await crypto.subtle.deriveBits(
    { name: "PBKDF2", hash: "SHA-256", salt, iterations: 600_000 }, material, 256,
  );
  return new Uint8Array(bits);
}

export function hasLocalPasskey() {
  if (!globalThis.crypto?.subtle) throw new Error("Open the app over HTTPS or localhost to use local admin editing.");
  return readRecord() !== null;
}

export async function createLocalPasskey(key) {
  if (typeof key !== "string" || !key.trim()) throw new Error("Enter a local passphrase.");
  const salt = crypto.getRandomValues(new Uint8Array(SALT_BYTES));
  const verifier = await derive(key, salt);
  // Another tab may have finished setup during derivation.
  if (hasLocalPasskey()) throw new Error("A local passphrase already exists. Reload to unlock.");
  try {
    localStorage.setItem(STORAGE_KEY, btoa(String.fromCharCode(...salt, ...verifier)));
  } catch {
    throw new Error("Could not save the local passphrase. Check browser storage and try again.");
  }
}

export async function verifyLocalPasskey(key) {
  const record = readRecord();
  if (!record || typeof key !== "string" || !key.trim()) return false;
  const verifier = await derive(key, record.subarray(0, SALT_BYTES));
  let difference = 0;
  for (let i = 0; i < verifier.length; i++) difference |= verifier[i] ^ record[SALT_BYTES + i];
  return difference === 0;
}
