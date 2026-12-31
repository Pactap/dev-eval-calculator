const curve = { name: "ECDSA", namedCurve: "P-256" };
const algorithm = { name: "ECDSA", hash: "SHA-256" };
const message = digest => new TextEncoder().encode("PEC report v1 " + digest);

export async function fingerprint(file) {
  if (!globalThis.crypto?.subtle) throw new Error("Open the calculator over HTTPS or localhost.");
  const bytes = await crypto.subtle.digest("SHA-256", await file.arrayBuffer());
  return Array.from(new Uint8Array(bytes), b => b.toString(16).padStart(2, "0")).join("");
}

export const validReportId = id => typeof id === "string" && /^[A-F0-9]{32}$/.test(id);

// The PDF includes this ID. Hash the finished file separately for its signature.
export async function newReportId() {
  // Unsigned exports also work in browsers where Web Crypto hashing requires HTTPS.
  if (!crypto.subtle) return Array.from(crypto.getRandomValues(new Uint8Array(16)), b => b.toString(16).padStart(2, "0")).join("").toUpperCase();
  const seed = crypto.getRandomValues(new Uint8Array(32));
  return (await fingerprint(new Blob([seed]))).slice(0, 32).toUpperCase();
}

export async function validatePdf(file) {
  if (!file.size) throw new Error("The PDF is empty. Download the original again.");
  if (file.size > 20 * 1024 * 1024) throw new Error("Choose a PDF up to 20 MiB.");
  const header = await file.slice(0, 8).text();
  const end = await file.slice(-1024).text();
  if (!/^%PDF-\d\.\d/.test(header) || !end.trimEnd().endsWith("%%EOF")) {
    throw new Error("This file is not a complete PDF. Choose the original download.");
  }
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
export async function localReport(digest, canSign) {
  const id = "devEvalPdf.v1." + digest;
  if (canSign) {
    const pair = await crypto.subtle.generateKey(curve, false, ["sign", "verify"]);
    const publicKey = await crypto.subtle.exportKey("jwk", pair.publicKey);
    const signature = await signFingerprint(digest, pair.privateKey);
    if (!canSign()) return false;
    localStorage.setItem(id, JSON.stringify({ publicKey, signature }));
  }
  const receipt = JSON.parse(localStorage.getItem(id));
  return receipt ? verifyFingerprint(digest, receipt.signature, receipt.publicKey) : false;
}
