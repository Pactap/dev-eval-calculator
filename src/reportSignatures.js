const curve = { name: "ECDSA", namedCurve: "P-256" };
const algorithm = { name: "ECDSA", hash: "SHA-256" };
const message = digest => new TextEncoder().encode("PEC report v1 " + digest);

export async function fingerprint(file) {
  if (!globalThis.crypto?.subtle) throw new Error("Open the calculator over HTTPS or localhost.");
  const bytes = await crypto.subtle.digest("SHA-256", await file.arrayBuffer());
  return Array.from(new Uint8Array(bytes), b => b.toString(16).padStart(2, "0")).join("");
}

export async function signFingerprint(digest, privateKey) {
  const signature = await crypto.subtle.sign(algorithm, privateKey, message(digest));
  return Array.from(new Uint8Array(signature));
}

export async function verifyFingerprint(digest, signature, publicJwk) {
  const key = await crypto.subtle.importKey("jwk", publicJwk, curve, false, ["verify"]);
  return crypto.subtle.verify(algorithm, key, Uint8Array.from(signature), message(digest));
}

// Browser-only receipts are trusted only in this profile. Discard the private key.
export async function localReport(digest, sign) {
  const id = "devEvalPdf.v1." + digest;
  if (sign) {
    const pair = await crypto.subtle.generateKey(curve, false, ["sign", "verify"]);
    const publicKey = await crypto.subtle.exportKey("jwk", pair.publicKey);
    const signature = await signFingerprint(digest, pair.privateKey);
    localStorage.setItem(id, JSON.stringify({ publicKey, signature }));
  }
  const receipt = JSON.parse(localStorage.getItem(id));
  return receipt ? verifyFingerprint(digest, receipt.signature, receipt.publicKey) : false;
}
