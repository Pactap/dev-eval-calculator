import { readFileSync } from "node:fs";
import { inflateSync } from "node:zlib";

export function pdfText(path: string) {
  return pageText(readFileSync(path, "latin1"));
}

// Only jsPDF's compressed page streams belong in text assertions. Image and font streams are separate.
export function pageText(raw: string) {
  const count = Number(/\/Type \/Pages\n\/Kids \[[^\]]*\]\n\/Count (\d+)/.exec(raw)?.[1]);
  const pages = raw.matchAll(/\/Contents (\d+) 0 R\n>>\nendobj\n\1 0 obj\n<<\n\/Length (\d+)\n\/Filter \/FlateDecode\n>>\nstream\n/g);
  const text = Array.from(pages, page => {
    // A compressed stream can itself end in CR. Only /Length separates its bytes from the newline.
    const start = page.index + page[0].length;
    const end = start + Number(page[2]);
    if (!raw.startsWith("\nendstream", end)) throw new Error("Invalid PDF page length");
    return inflateSync(Buffer.from(raw.slice(start, end), "latin1")).toString("latin1");
  });
  if (!count || text.length !== count) throw new Error("Could not read every PDF page");
  return text.join("\n");
}
