import { test } from "@e2e-dev/web";
import { expect } from "e2e";
import { pdfText } from "./pdfText";
import { APP_VERSION } from "../src/version.js";
import { DEFAULT_CONFIG } from "../src/constants.js";

test("verification links open the PDF picker without requiring an evaluation", async ({ app, browser }) => {
  await app.open("/#verify");
  await expect(browser.locator("#verify-file")).toBeVisible();
});

test("the footer and current Framework entry show this release", async ({ app, browser, screen }) => {
  await app.open("/");
  await expect(browser.locator(".app__footer")).toContainText("v" + APP_VERSION);
  await screen.getByRole("tab", "Framework").tap();
  await expect(browser.locator(".doc-version").first()).toContainText("v" + APP_VERSION);
  await expect(browser.locator(".doc-version").first()).toContainText(/\bcurrent\b/i);
});

test("one day scores fractional hours and exact ticket band edges", async ({ app, browser, screen }) => {
  await app.open("/");
  const start = screen.getByLabel("Evaluation Start Date *");
  await start.fill("2026-06-01");
  const quarter = screen.getByLabel("Financial quarter *");
  await quarter.selectOption({ index: 1 });
  const original = await quarter.inputValue();
  const end = screen.getByLabel("Evaluation End Date *");
  await end.fill("2026-12-31");
  await expect(quarter).toHaveValue("Multi-quarter");
  await screen.getByLabel("Employee ID *").fill("TEST101");
  await end.fill("2026-06-01");
  await expect(quarter).toHaveValue(original);
  await screen.getByRole("button", "Lock").first().tap();
  const ticketLabels = browser.locator(".metric__input-field .label");
  await expect(ticketLabels.nth(2)).toContainText(/tickets assigned/i);
  await expect(ticketLabels.nth(3)).toContainText(/tickets marked closed/i);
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
  await expect(browser.locator(".sprint-card__number").last()).toHaveValue("003");
});

test("numbered drafts retain nicknames through renumbering, locking and PDF export", async ({ app, screen, browser }) => {
  await app.open("/");
  const numbers = browser.locator(".sprint-card__number");
  await expect(numbers.first()).toHaveValue("001");
  await numbers.first().fill("7");
  await browser.locator(".sprint-card__nickname").first().fill("Kickoff");
  await expect(numbers.first()).toHaveValue("007");
  await screen.getByLabel("Employee ID *").fill("TEST101");
  await screen.getByLabel("Evaluation Start Date *").fill("2026-06-01");
  await screen.getByLabel("Financial quarter *").selectOption({ index: 1 });
  await screen.getByRole("button", "Lock").first().tap();
  await expect(numbers).toHaveCount(6);
  const add = screen.getByRole("button", "Add sprint");
  await expect(add).toBeDisabled();
  await expect(screen.getByRole("button", "Remove")).toHaveCount(0);
  await screen.getByRole("button", "Unlock", { exact: true }).first().tap();
  await expect(add).toBeEnabled();
  await add.tap();
  await expect(numbers).toHaveCount(7);
  await screen.getByRole("button", "Remove").last().tap();
  await screen.getByRole("button", "Lock", { exact: true }).first().tap();
  await expect(add).toBeDisabled();
  await expect(numbers).toHaveCount(6);
  await expect(numbers.last()).toHaveValue("012");
  await browser.locator(".sprint-card__nickname").last().fill("Release");
  await numbers.first().fill("042");
  await expect(numbers.nth(1)).toHaveValue("043");
  await expect(numbers.last()).toHaveValue("047");
  const names = browser.locator(".q-summary__name");
  await expect(names.first()).toContainText("Sprint 042 - Kickoff");
  await expect(names.last()).toContainText("Sprint 047 - Release");
  await browser.locator("article button").first().tap();
  await expect(numbers.first()).toBeDisabled();
  await expect(browser.locator(".sprint-card__nickname").first()).toBeDisabled();
  await screen.getByRole("button", "Reports").tap();
  await screen.getByRole("button", "Export PDF").tap();
  const pdf = await browser.waitForDownload(() => screen.getByRole("button", "General user").tap(), { timeout: 45000 });
  const date = new Date().toLocaleDateString("sv-SE", { timeZone: "Asia/Kolkata" });
  expect(pdf.suggestedFilename).toBe(`Dev-Eval-Report-Sprints-042-047-${date}.pdf`);
  const pages = pdfText(pdf.absolutePath);
  expect(pages).toContain("Performance Evaluation Centre v" + APP_VERSION);
  expect(pages).toContain("Sprint 042 - Kickoff");
  expect(pages).toContain("Sprint 047 - Release");
});

test("manual rows use the next number without losing work on invalid edits", async ({ app, screen, browser }) => {
  await app.open("/");
  const add = screen.getByRole("button", "Add sprint");
  const numbers = browser.locator(".sprint-card__number");
  await numbers.first().fill("098");
  await add.tap();
  await add.tap();
  await expect(numbers.last()).toHaveValue("100");
  await numbers.nth(1).fill("105");
  await numbers.first().fill("999");
  await expect(numbers.first()).toHaveValue("098");
  await expect(numbers.nth(1)).toHaveValue("105");
  await numbers.nth(1).fill("1.5");
  await expect(numbers.nth(1)).toHaveValue("105");
  await numbers.last().fill("105");
  await expect(numbers.last()).toHaveValue("100");
});

test("an overlapping second sprint blocks locking and export until corrected", async ({ app, browser, screen }) => {
  await app.open("/");
  await screen.getByLabel("Employee ID *").fill("TEST101");
  await screen.getByLabel("Evaluation Start Date *").fill("2026-06-01");
  await screen.getByRole("button", "Add sprint").tap();
  const dates = browser.locator("article input[type=date]");
  for (const [i, date] of ["01", "05", "03", "10"].entries()) await dates.nth(i).fill("2026-06-" + date);
  const lock = browser.locator(".sprint-grid article:nth-of-type(2) button").first();
  await expect(lock).toBeDisabled();
  await screen.getByRole("button", "Reports").tap();
  await expect(browser.locator("#reports")).toContainText(/overlap/i);
  await expect(screen.getByRole("button", "Export PDF")).toBeDisabled();
  await dates.nth(2).fill("2026-06-05");
  await expect(dates.first()).toHaveValue("2026-06-01");
  await expect(lock).toBeEnabled();
  await expect(screen.getByRole("button", "Export PDF")).toBeEnabled();
});

test("invalid capacity or base prevents full and provisional export with frozen work", async ({ app, browser, screen }) => {
  await app.open("/");
  await screen.getByLabel("Employee ID *").fill("TEST202");
  await screen.getByLabel("Evaluation Start Date *").fill("2025-06-02");
  const dates = browser.locator("article input[type=date]");
  await dates.first().fill("2025-06-02");
  await dates.last().fill("2025-06-06");
  await screen.getByLabel("Completed").first().fill("20");
  await browser.locator("article button").first().tap();
  await screen.getByRole("button", "Reports").tap();
  const pdf = screen.getByRole("button", "Export PDF");
  for (const field of ["#quarterBase", "#dailyCapacity"]) {
    await browser.locator(field).fill("0");
    await expect(pdf).toBeDisabled();
    await screen.getByRole("radio", "Provisional").tap();
    await expect(pdf).toBeDisabled();
    await browser.locator(field).fill(field === "#quarterBase" ? "90" : "6");
    await expect(pdf).toBeEnabled();
    await screen.getByRole("radio", "Full evaluation").tap();
    await expect(pdf).toBeEnabled();
  }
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
  await screen.getByRole("button", "Reports").tap();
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

test("General user export collects a missing employee ID without requiring Admin access", async ({ app, browser, screen }) => {
  await app.open("/");
  await screen.getByLabel("Evaluation Start Date *").fill("2026-06-01");
  const end = screen.getByLabel("Evaluation End Date *");
  await end.fill("9999-12-31");
  await expect(browser.locator(".quarter-config")).toContainText("1,096");
  await end.fill("2026-06-05");
  await screen.getByLabel("Financial quarter *").selectOption({ index: 1 });
  await screen.getByRole("button", "Lock").first().tap();
  await screen.getByRole("button", "Reports").tap();
  await screen.getByLabel("Tickets Assigned").first().fill("2.5");
  await expect(screen.getByRole("button", "Export PDF")).toBeDisabled();
  await expect(browser.locator("#reports")).toContainText("whole ticket counts");
  await screen.getByLabel("Tickets Assigned").first().fill("2");
  await screen.getByRole("button", "Export PDF").tap();
  const download = screen.getByRole("button", "General user");
  await expect(download).toBeDisabled();
  await expect(screen.getByRole("button", "Admin", { exact: true })).toBeDisabled();
  await browser.locator(".export-dialog__employee input").fill("EMP333");
  await expect(screen.getByRole("button", "Admin", { exact: true })).toBeEnabled();
  const file = await browser.waitForDownload(() => download.tap(), { timeout: 45000 });
  const text = pdfText(file.absolutePath);
  expect(text).toContain("EMP333");
  expect(text).toContain("UNSIGNED");
  expect(text).not.toContain("ADMIN SIGNED");
  await expect(browser.locator(".toaster")).toContainText("No copy was archived");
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
  await screen.getByRole("button", "Reports").tap();
  await screen.getByRole("button", "Export PDF").tap();
  const pdf = await browser.waitForDownload(() => screen.getByRole("button", "General user").tap(), { timeout: 45000 });
  expect(pdf.suggestedFilename).toMatch(/^Dev-Eval-Report-Sprint-001-\d{4}-\d{2}-\d{2}\.pdf$/);
  const page = pdfText(pdf.absolutePath);
  expect(page).toContain("03 Jun 2026");
  expect(page).not.toContain("23 Jan 2031");
});
