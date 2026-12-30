import { readFileSync } from "node:fs";
import { inflateSync } from "node:zlib";

export function pdfText(path: string) {
  const raw = readFileSync(path, "latin1");
  return Array.from(raw.matchAll(/\bstream\r?\n([\s\S]*?)\r?\nendstream/g), stream => {
    try { return inflateSync(Buffer.from(stream[1], "latin1")).toString("latin1"); } catch { return ""; }
  }).join("");
}
