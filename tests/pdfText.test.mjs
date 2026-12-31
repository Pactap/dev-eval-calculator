import assert from "node:assert/strict";
import test from "node:test";
import { jsPDF } from "jspdf";
import { pageText } from "./pdfText.ts";

test("read every report page even when the compressed payload ends with a carriage return", () => {
  const doc = new jsPDF({ compress: true });
  doc.text("entry 8999", 12, 12);
  doc.addPage().text("Final page", 12, 12);
  const raw = doc.output();
  assert.ok(raw.includes("\r\nendstream"));
  const text = pageText(raw);
  assert.match(text, /entry 8999/);
  assert.match(text, /Final page/);
  assert.throws(() => pageText(raw.replace("\r\nendstream", "\nendstream")));
  assert.throws(() => pageText(raw.replace("\r\nendstream", "x\nendstream")));
  assert.throws(() => pageText(raw.replace("/Contents", "/Missing")));
});
