import test from "node:test";
import assert from "node:assert/strict";
import { sprintCompanyHolidays } from "../src/availability.js";
import { completedSprints } from "../src/scoring.js";
import { reportFileName } from "../src/pdfReport.js";
import { fingerprint, signFingerprint, verifyFingerprint } from "../src/reportSignatures.js";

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
