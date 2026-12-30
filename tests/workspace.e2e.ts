import { test } from "@e2e-dev/web";
import { expect } from "e2e";
import { readFileSync } from "node:fs";
import { inflateSync } from "node:zlib";
import { DEFAULT_CONFIG } from "../src/constants.js";

test("one day scores fractional hours and exact ticket band edges", async ({ app, browser, screen }) => {
  await app.open("/");
  const start = screen.getByLabel("Evaluation Start Date *");
  await start.fill("2026-06-01");
  await screen.getByLabel("Evaluation End Date *").fill("2026-06-01");
  await screen.getByLabel("Financial quarter *").selectOption({ index: 1 });
  await screen.getByRole("button", "Lock").first().tap();
  await screen.getByLabel("Completed").fill("2.4");
  await screen.getByLabel("Tickets Assigned").fill("10");
  await screen.getByLabel("Tickets Marked Closed").first().fill("10");
  await screen.getByLabel("Tickets Reopened").fill("1");
  const table = browser.locator(".score-table");
  for (const label of ["30-40", "91-100%", "0-10%", "68.40"]) await expect(table).toContainText(label);
  await screen.getByLabel("Completed").fill("1.8");
  await screen.getByLabel("Tickets Marked Closed").last().fill("7");
  await expect(table).toContainText("30-40");
  await expect(table).toContainText("70-80%");
  await screen.getByRole("tab", "Analytics").tap();
  await expect(browser.locator("canvas").first()).toBeVisible();
  await screen.getByRole("tab", "Framework").tap();
  await expect(screen.getByText(/Below 70% \(0\.20×\)/).first()).toBeVisible();
});

test("remove then add keeps sprint names unique", async ({ app, screen, browser }) => {
  await app.open("/");
  const add = screen.getByRole("button", "Add sprint");
  await add.tap();
  await screen.getByRole("button", "Remove").first().tap();
  await add.tap();
  await expect(browser.locator(".sprint-card__name").last()).toHaveValue("Sprint 3");
});

test("reversed sprint dates explain the issue and prevent lock", async ({ app, browser }) => {
  await app.open("/");
  await browser.locator("article input[type=date]").first().fill("2026-06-02");
  await browser.locator("article input[type=date]").last().fill("2026-06-01");
  await expect(browser.locator("article")).toContainText("Sprint start date is after the end date");
  await expect(browser.locator("article button").first()).toBeDisabled();
});

test("missing grade requires a selection before lock and export", async ({ app, screen, browser }) => {
  await browser.addInitScript(() => location.protocol === "http:" && localStorage.setItem("devEvalConfig.v1", JSON.stringify({
    codeQualityOptions: [{ label: "Great", multiplier: 1.5 }, { label: "Good", multiplier: 1.3 }],
  })));
  await app.open("/");
  await screen.getByLabel("Employee ID *").fill("TEST123");
  await browser.locator(".quarter-config input[type=date]").first().fill("2026-06-01");
  for (const field of [0, 1]) await browser.locator("article input[type=date]").nth(field).fill("2026-06-01");
  await browser.locator("article input[type=number]").first().fill("2");
  await expect(browser.locator(".score-table tbody tr").nth(1)).toContainText("0.00x");
  const lock = browser.locator("article button").first();
  const pdf = screen.getByRole("button", "Export PDF");
  await expect(lock).toBeDisabled();
  await expect(pdf).toBeDisabled();
  await screen.getByRole("button", "Good").tap();
  await expect(lock).toBeEnabled();
  await expect(pdf).toBeEnabled();
});

test("numeric string thresholds and custom zero-closed label survive reload", async ({ app, browser }) => {
  const config = {
    bandsVersion: 2,
    plannedHoursBands: DEFAULT_CONFIG.plannedHoursBands.map(b => ({ ...b, min: String(b.min), max: String(b.max) })),
    issuePersistBands: [{ label: "No closures", min: 0, max: null, multiplier: -0.5 }],
  };
  await browser.addInitScript(cfg => location.protocol === "http:" && localStorage.setItem("devEvalConfig.v1", JSON.stringify(cfg)), config);
  await app.open("/");
  for (const field of [0, 1]) await browser.locator("article input[type=date]").nth(field).fill("2026-06-01");
  await browser.locator("article input[type=number]").first().fill("1.8");
  await expect(browser.locator(".score-table")).toContainText("30-40");
  await expect(browser.locator(".score-table")).toContainText("No closures");
});

test("downloaded PDF includes only company holidays in the evaluation", async ({ app, screen, browser }) => {
  await browser.addInitScript(() => location.protocol === "http:" && localStorage.setItem("devEvalConfig.v1", JSON.stringify({
    holidays: ["2026-06-03", "2031-01-23"],
  })));
  await app.open("/");
  await screen.getByLabel("Employee ID *").fill("TEST101");
  await browser.locator(".quarter-config input[type=date]").first().fill("2026-06-01");
  await browser.locator("article input[type=date]").first().fill("2026-06-01");
  await browser.locator("article input[type=date]").last().fill("2026-06-05");
  const pdf = await browser.waitForDownload(() => screen.getByRole("button", "Export PDF").tap());
  // jsPDF compresses page content with FlateDecode.
  const raw = readFileSync(pdf.absolutePath, "latin1");
  const stream = raw.match(/\bstream\r?\n([\s\S]*?)\r?\nendstream/);
  const page = inflateSync(Buffer.from(stream![1], "latin1")).toString("latin1");
  expect(page).toContain("03 Jun 2026");
  expect(page).not.toContain("23 Jan 2031");
});
