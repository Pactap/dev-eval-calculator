import test from "node:test";
import assert from "node:assert/strict";
import { sprintCoverage } from "../src/utils.js";
import { sprintCompanyHolidays } from "../src/availability.js";
import { completedSprints } from "../src/scoring.js";
import { reportFileName, wrapFeedback } from "../src/pdfReport.js";
import { localReport, validatePdf, newReportId, validReportId, fingerprint, signFingerprint, verifyFingerprint } from "../src/reportSignatures.js";

test("export review identifies gaps in sprint coverage", () => {
  const coverage = (...numbers) => sprintCoverage(numbers.map(number => ({ number })));
  assert.equal(coverage(7), "007");
  assert.equal(coverage(7, 8, 9), "007 – 009");
  assert.equal(coverage(7, 9, 10), "007, 009, 010");
  assert.equal(coverage(7, 8, 10), "007, 008, 010");
});

test("multilingual feedback wraps at words without splitting graphemes or losing symbols", () => {
  const clusters = text => Array.from(new Intl.Segmenter().segment(text), s => s.segment);
  const measure = text => clusters(text).length;
  const note = "Good ≥ 80% · काम 👩🏽‍💻 " + "परीक्षण".repeat(70);
  const lines = wrapFeedback(note, 12, measure);
  assert.equal(lines[0], "Good ≥ 80% ");
  assert.ok(lines.every(line => measure(line) <= 12));
  assert.deepEqual(lines.flatMap(clusters), clusters(note));
});

test("sign-out during local signing prevents a receipt from being persisted", async () => {
  let active = true;
  const pending = localReport("0".repeat(64), () => active);
  active = false;
  assert.equal(await pending, false);
});

test("unsigned print IDs are available without a secure-context digest", async t => {
  const original = Object.getOwnPropertyDescriptor(globalThis, "crypto");
  t.after(() => Object.defineProperty(globalThis, "crypto", original));
  Object.defineProperty(globalThis, "crypto", { configurable: true, value: { getRandomValues: crypto.getRandomValues.bind(crypto) } });
  assert.ok(validReportId(await newReportId()));
  await assert.rejects(fingerprint(new Blob(["test"])), /HTTPS/);
});

test("unique PDF IDs and file checks reject incomplete, empty and oversized selections", async () => {
  const id = await newReportId();
  assert.ok(validReportId(id));
  assert.notEqual(await newReportId(), id);
  await validatePdf(new Blob(["%PDF-1.4\nbody\n%%EOF\n"]));
  await assert.rejects(validatePdf(new Blob([])), /empty/);
  await assert.rejects(validatePdf({ size: 21 * 1024 * 1024 }), /20 MiB/);
  for (const contents of ["%PDF-1.4", "text %%EOF"]) {
    await assert.rejects(validatePdf(new Blob([contents])), /complete PDF/);
  }
});

test("provisional reports select only fully elapsed, locked, in-period sprints with productive days", () => {
  const row = { locked: true, startDate: "2027-01-01", endDate: "2027-01-15", lockedResult: { wdTotal: 10, bp: 12 } };
  const rows = [row, { ...row, startDate: "2026-12-31" }, { ...row, endDate: "2027-02-01" },
    { ...row, locked: false }, { ...row, lockedResult: { wdTotal: 10, bp: 0 } },
    { ...row, lockedResult: { wdTotal: 10, bp: 8, leaks: true } }, { ...row, endDate: "2027-01-31" }];
  const select = today => completedSprints(rows, "2027-01-01", "2027-01-31", today);
  assert.deepEqual(select("2027-01-15"), []);
  assert.deepEqual(select("2027-01-16"), [row]);
  assert.deepEqual(select("2027-02-04"), [row, rows.at(-1)]);
});

test("report holidays respect locked exclusions, restricted leave and shared start days", () => {
  const row = { startDate: "2027-03-01", endDate: "2027-03-15", sharesStartBoundary: true,
    restrictedHoliday: "2027-03-10", sprintHolidays: ["2027-03-01", "2027-03-03", "2027-03-10", "2027-03-20"] };
  assert.deepEqual(sprintCompanyHolidays(row, ["2027-03-05"]), ["2027-03-03"]);
});

test("filename uses report order and India date across midnight", () => {
  const stamp = new Date("2026-12-31T18:30:00Z");
  assert.equal(reportFileName([{ number: 9 }], "Sam Lee", stamp), "Dev-Eval-Report-Sam-Lee-Sprint-009-2027-01-01.pdf");
  assert.equal(reportFileName([{ number: 8 }, { number: 12 }], "", stamp, true),
    "Dev-Eval-Report-Provisional-Sprints-008-012-2027-01-01.pdf");
});

test("a detached signature validates only the exact downloaded bytes", async () => {
  const pair = await crypto.subtle.generateKey({ name: "ECDSA", namedCurve: "P-256" }, false, ["sign", "verify"]);
  const key = await crypto.subtle.exportKey("jwk", pair.publicKey);
  const digest = await fingerprint(new Blob(["test report"]));
  const other = await fingerprint(new Blob(["test report "]));
  const signature = await signFingerprint(digest, pair.privateKey);
  assert.equal(await verifyFingerprint(digest, signature, key), true);
  assert.equal(await verifyFingerprint(other, signature, key), false);
});
