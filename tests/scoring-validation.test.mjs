import test from "node:test";
import assert from "node:assert/strict";
import { completedSprints, isPositiveNumber, sprintOverlaps } from "../src/scoring.js";

const row = (number, startDate, endDate, extra) => ({
  number, startDate, endDate, sprintHolidays: [], ...extra,
});

test("base and capacity accept positive decimals but reject non-finite or nonpositive values", () => {
  for (const value of [0, -1, NaN, Infinity, -Infinity, "", null]) assert.equal(isPositiveNumber(value), false);
  assert.equal(isPositiveNumber(0.25), true);
});

test("a shared endpoint is counted only once unless a locked row already owns it", () => {
  const first = row(1, "2027-01-04", "2027-01-06");
  const second = row(2, "2027-01-06", "2027-01-08", { locked: true, sharesStartBoundary: true });
  assert.deepEqual(sprintOverlaps([first, second]), ["", ""]);
  assert.deepEqual(sprintOverlaps([first, { ...second, sharesStartBoundary: false }]).map(Boolean), [true, true]);
  assert.deepEqual(sprintOverlaps([{ ...first, endDate: "2027-01-07" }, second]).map(Boolean), [true, true]);
});

test("intersection must contain a working day for both frozen and current calendars", () => {
  const a = row(1, "2027-01-04", "2027-01-11", { locked: true, sprintHolidays: ["2027-01-08"] });
  const b = row(2, "2027-01-08", "2027-01-12", { sprintHolidays: ["2027-01-11"] });
  assert.deepEqual(sprintOverlaps([a, b]), ["", ""]); // Friday + weekend + Monday excluded
  assert.deepEqual(sprintOverlaps([a, { ...b, sprintHolidays: [] }]).map(Boolean), [true, true]);
});

test("a long overlapping period detects a conflict after excluded weekdays and a weekend", () => {
  const a = row(1, "2027-01-08", "9999-12-31", { locked: true, sprintHolidays: ["2027-01-08"] });
  const b = row(2, "2027-01-08", "9999-12-31", { sprintHolidays: ["2027-01-11"] });
  assert.deepEqual(sprintOverlaps([a, b]).map(Boolean), [true, true]);
});

test("nonadjacent overlaps block affected rows, and provisional checks only included sprints", () => {
  const locked = { locked: true, lockedResult: { bp: 5 } };
  const rows = [
    row(1, "2027-01-04", "2027-01-08", locked),
    row(2, "2027-01-11", "2027-01-12", locked),
    row(3, "2027-01-05", "2027-01-06"),
  ];
  const provisional = () => completedSprints(rows, "2027-01-01", "2027-01-31", "2027-02-01");
  assert.deepEqual(sprintOverlaps(rows).map(Boolean), [true, false, true]);
  assert.deepEqual(sprintOverlaps(provisional()), ["", ""]);
  rows[2] = { ...rows[2], ...locked };
  assert.deepEqual(sprintOverlaps(provisional()).map(Boolean), [true, false, true]);
});
