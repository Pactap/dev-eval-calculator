import { test } from "@e2e-dev/web";
import { expect, secrets } from "e2e";
import { readFileSync, writeFileSync } from "node:fs";
import { APP_VERSION } from "../src/version.js";
import { pdfText } from "./pdfText";

async function openShared({ app, screen, browser }) {
  await browser.addInitScript(() => { if (location.protocol === "http:") window.testApi = "/api/" + crypto.randomUUID(); });
  await app.open("/");
  await screen.getByRole("link", "Admin sign in").tap();
}

test("public exports are unsigned, Admin signs completed sprints, anyone can verify", async ({ app, screen, browser }) => {
  await browser.addInitScript(() => { if (location.protocol === "http:") window.testApi = "/api/" + crypto.randomUUID(); });
  await app.open("/");
  await screen.getByLabel("Employee ID *").fill("TEST111");
  await screen.getByLabel("Evaluation Start Date *").fill("2025-01-01");
  await screen.getByLabel("Financial quarter *").selectOption({ index: 1 });
  await screen.getByRole("button", "Lock").first().tap();
  await browser.locator(".sprint-card__nickname").first().fill("Included");
  await browser.locator(".sprint-card__nickname").last().fill("Excluded");
  await expect(browser.locator("#reports")).toHaveCount(0);
  await screen.getByRole("button", "Reports").tap();
  await screen.getByRole("radio", "Provisional").tap();
  await screen.getByRole("button", "Export PDF").tap();
  await expect(screen.getByRole("alert").first()).toContainText("Lock a sprint");
  await screen.getByLabel("Completed").first().fill("48");
  await screen.getByLabel("Tickets Assigned").first().fill("12");
  await screen.getByLabel("Tickets Marked Closed").first().fill("10");
  await browser.locator("article button").first().tap();
  await expect(browser.locator("#reports canvas")).toHaveCount(7);
  await expect(browser.locator("#reports")).toContainText("1 of 6");
  await expect(browser.locator("#reports")).not.toContainText("Excluded");
  await screen.getByRole("tab", "Analytics").tap();
  await expect(browser.locator("canvas")).toHaveCount(7);
  await expect(screen.getByRole("radio", "Provisional")).toBeChecked();
  await screen.getByRole("tab", "Workspace").tap();
  await screen.getByRole("radio", "Full evaluation").tap();
  await expect(browser.locator(".report-notes summary")).toHaveCount(0);
  await screen.getByRole("button", "Export PDF").tap();
  const unsigned = await browser.waitForDownload(() => screen.getByRole("button", "General user").tap(), { timeout: 45000 });
  await screen.getByRole("link", "Admin sign in").tap();
  await screen.getByPlaceholder("Passkey").fill(secrets.get("passkey"));
  await screen.getByRole("button", "Sign in").tap();
  await expect(screen.getByRole("button", "Sign out")).toBeVisible();
  await screen.getByRole("button", "Add developer").tap();
  for (const [label, value] of Object.entries({
    "First name": "Test", "Last name": "Developer", "Employee ID": "TEST111", "Email ID": "TEST111@example.test",
    "Designation": "Developer", "Date of joining": "2022-01-01",
  })) await screen.getByLabel(label).first().fill(value);
  await screen.getByRole("button", "Save developer").tap();
  await expect(browser.locator("#developers")).toContainText("Saved ");
  await screen.getByRole("link", "Back to calculator").tap();
  await screen.getByRole("combobox", "Select developer").fill("TEST111");
  await screen.getByRole("option", /TEST111/).tap();
  await screen.getByRole("button", "Use current evaluation").tap();
  await screen.getByRole("radio", "Provisional").tap();
  await browser.locator(".report-notes summary").tap();
  await screen.getByLabel("Manager observations").fill("Excellent delivery");
  await screen.getByRole("radio", "Full evaluation").tap();
  await expect(screen.getByLabel("Manager observations")).toHaveValue("");
  await screen.getByLabel("Manager observations").fill("Draft feedback only");
  await screen.getByRole("radio", "Provisional").tap();
  await expect(screen.getByLabel("Manager observations")).toHaveValue("Excellent delivery");
  await screen.getByLabel("Development goals").fill("Document release checks");
  // This download includes chart rendering and a round trip to the registry.
  async function adminExport() {
    await screen.getByRole("button", "Export PDF").tap();
    await screen.getByRole("button", "Admin", { exact: true }).tap();
    await expect(screen.getByLabel("Admin passkey")).toHaveCount(0);
    await expect(browser.locator("dialog")).toContainText("TEST111");
    await expect(browser.locator("dialog")).toContainText("private history");
  }
  await adminExport();
  const signed = await browser.waitForDownload(() => screen.getByRole("button", "Save and download").tap(), { timeout: 45000 });
  expect(signed.suggestedFilename).toContain("Provisional-Test-Developer-Sprint-001-");
  expect(pdfText(unsigned.absolutePath)).toContain("UNSIGNED");
  const text = pdfText(signed.absolutePath);
  expect(text).toContain("Performance Evaluation Centre v" + APP_VERSION);
  expect(text).toContain("ADMIN SIGNED");
  expect(text).toContain("Excellent delivery");
  expect(text).not.toContain("Draft feedback only");
  for (const title of ["Score composition", "Achieved vs target", "Strengths", "Score contribution", "Parameter trends", "Hours utilization", "Ticket throughput"]) {
    expect(text).toContain(title);
  }
  expect(text).toContain("Document release checks");
  const link = readFileSync(signed.absolutePath, "latin1").match(/#verify\/([A-F0-9]{32})/);
  expect(link).toBeTruthy();
  expect(text).toContain("Report ID " + link![1]);
  expect(pdfText(unsigned.absolutePath)).toContain("Report ID ");
  expect(text).toContain("PROVISIONAL");
  expect(text).toContain("Sprint 001 - Included");
  expect(text).not.toContain("Excluded");
  await adminExport();
  await expect(screen.getByRole("button", "Save and download")).toBeEnabled();
  await browser.route("**/archive", route => route.fulfill({ status: 503, json: {} }));
  await screen.getByRole("button", "Save and download").tap();
  await expect(screen.getByText(/Could not generate PDF: Private storage unavailable/)).toBeVisible();
  const file = browser.locator(".pdf-verifier input");
  const result = browser.locator(".pdf-verifier [role=status]");
  const delayed = Promise.withResolvers<void>();
  await browser.route("**/reports/verify", async route => {
    await delayed.promise;
    await route.continue();
  });
  await file.setInputFiles([signed.absolutePath]);
  await expect(result).toContainText("Checking PDF");
  await screen.getByRole("button", "Sign out").tap();
  await expect(browser.locator(".report-notes summary")).toHaveCount(0);
  const response = browser.waitForResponse("**/reports/verify");
  delayed.resolve();
  await response;
  await browser.unroute("**/reports/verify");
  await expect(result).toHaveCount(0);
  await file.setInputFiles([signed.absolutePath]);
  await expect(result).toContainText("Admin signature verified");
  const changed = signed.absolutePath + ".changed.pdf";
  writeFileSync(changed, Buffer.concat([readFileSync(signed.absolutePath), Buffer.from(" ")]));
  await file.setInputFiles([changed]);
  await expect(result).toContainText("No valid Admin signature");
  await expect(result).toContainText(".changed.pdf");
  await file.setInputFiles([unsigned.absolutePath]);
  await expect(result).toContainText("No valid Admin signature");
  await expect(result).not.toContainText(".changed.pdf");
  const empty = signed.absolutePath + ".empty.pdf";
  writeFileSync(empty, "");
  await file.setInputFiles([empty]);
  await expect(result).toContainText("empty");
  writeFileSync(empty, "%PDF-1.4");
  await file.setInputFiles([empty]);
  await expect(result).toContainText("complete PDF");
  await browser.route("**/reports/verify", route => route.fulfill({ status: 429, json: {} }));
  await browser.evaluate(hash => { location.hash = hash; }, link![0]);
  await expect(result).toContainText("Too many requests");
  await browser.unroute("**/reports/verify");
  await screen.getByRole("button", "Retry ID check").tap();
  await expect(result).toContainText("Admin issuance verified");
  await file.setInputFiles([changed]);
  await expect(result).toContainText("No valid Admin signature");
  await file.setInputFiles([signed.absolutePath]);
  await expect(result).toContainText("Admin signature verified");
  await browser.evaluate(() => { location.hash = "#verify/" + "0".repeat(32); });
  await expect(result).toContainText("not registered");
  await browser.evaluate(() => { location.hash = "#verify/incomplete"; });
  await expect(result).toContainText("Invalid verification link");
  await expect(file).toBeDisabled();
  await screen.getByRole("link", "Verify another PDF").tap();
  await expect(result).toHaveCount(0);
});

test("local editing requires separate setup, confirmation and unlock after reload", async ({ app, screen, browser }) => {
  await app.open("/");
  await screen.getByRole("link", "Admin sign in").tap();
  await screen.getByLabel("New local passphrase").fill(secrets.get("local"));
  await screen.getByLabel("Confirm passphrase").fill(secrets.get("passkey"));
  const create = screen.getByRole("button", "Create and sign in");
  await create.tap();
  await expect(screen.getByRole("alert")).toContainText("do not match");
  await screen.getByLabel("Confirm passphrase").fill(secrets.get("local"));
  await create.tap();
  await expect(screen.getByRole("button", "Sign out")).toBeVisible({ timeout: 15000 });
  await browser.reload();
  await expect(browser.locator(".settings-panel")).toHaveCount(0);
  await screen.getByLabel("Local passphrase").fill(secrets.get("passkey"));
  await screen.getByRole("button", "Sign in").tap();
  await expect(screen.getByRole("alert")).toContainText("Incorrect local passphrase");
  await screen.getByLabel("Local passphrase").fill(secrets.get("local"));
  await screen.getByRole("button", "Sign in").tap();
  await expect(screen.getByRole("button", "Sign out")).toBeVisible();
  await screen.getByRole("link", "Back to calculator").tap();
  await screen.getByLabel("Employee ID *").fill("LOCAL7");
  await screen.getByLabel("Evaluation Start Date *").fill("2026-06-01");
  for (const field of [0, 1]) await browser.locator("article input[type=date]").nth(field).fill("2026-06-01");
  await screen.getByRole("button", "Reports").tap();
  await browser.locator(".report-notes summary").tap();
  await screen.getByLabel("Manager observations").fill("Local private note");
  await screen.getByLabel("Employee ID *").fill("SECOND222");
  await expect(screen.getByLabel("Manager observations")).toHaveValue("");
  await screen.getByLabel("Employee ID *").fill("LOCAL7");
  await expect(screen.getByLabel("Manager observations")).toHaveValue("Local private note");
  await screen.getByRole("button", "Export PDF").tap();
  await screen.getByRole("button", "Admin", { exact: true }).tap();
  await expect(screen.getByLabel("Admin passkey")).toHaveCount(0);
  const pdf = await browser.waitForDownload(() => screen.getByRole("button", "Sign and download").tap(), { timeout: 45000 });
  expect(pdfText(pdf.absolutePath)).toContain("LOCAL ADMIN");
  const named = pdf.absolutePath + ".LOCAL7.pdf";
  writeFileSync(named, readFileSync(pdf.absolutePath));
  await browser.locator(".pdf-verifier input").setInputFiles([named]);
  await expect(browser.locator(".pdf-verifier [role=status]")).toContainText("LOCAL7.pdf");
  await screen.getByRole("button", "Sign out").tap();
  await expect(browser.locator(".pdf-verifier [role=status]")).toHaveCount(0);
  await browser.reload();
  await screen.getByRole("button", "Reports").tap();
  await browser.locator(".pdf-verifier input").setInputFiles([pdf.absolutePath]);
  await expect(browser.locator(".pdf-verifier [role=status]")).toContainText("Admin signature verified");
});

test("local retry clears the error and sign-out discards invalid settings", async ({ app, screen, browser }) => {
  await app.open("/#admin/scoring");
  await screen.getByLabel("New local passphrase").fill(secrets.get("local"));
  await screen.getByLabel("Confirm passphrase").fill(secrets.get("local"));
  await screen.getByRole("button", "Create and sign in").tap();
  const label = screen.getByLabel("Code Quality Grades row 1 label");
  await expect(label).toBeVisible({ timeout: 15000 });
  await browser.evaluate(() => {
    const save = Storage.prototype.setItem;
    Storage.prototype.setItem = function (key, value) {
      if (key !== "devEvalConfig.v1") return save.call(this, key, value);
      Storage.prototype.setItem = save;
      throw new DOMException("Full", "QuotaExceededError");
    };
  });
  await label.fill("Recovered grade");
  const toast = browser.locator(".toaster");
  await expect(toast).toContainText("could not be saved");
  await screen.getByRole("button", "Retry save").tap();
  await expect(toast).toContainText("saved in this browser");
  await expect(toast).not.toContainText("could not be saved");
  await label.fill("");
  await expect(browser.locator(".settings-panel__error")).toContainText("unique name");
  await screen.getByRole("button", "Sign out").tap();
  await screen.getByRole("link", "Admin sign in").tap();
  await screen.getByLabel("Local passphrase").fill(secrets.get("local"));
  await screen.getByRole("button", "Sign in").tap();
  await expect(label).toHaveValue("Recovered grade");
  await expect(browser.locator(".settings-panel__error")).toHaveCount(0);
});

test("shared editing requires Worker acceptance and keeps usage out of public settings", async ({ app, screen, browser }) => {
  await browser.clock.install();
  await openShared({ app, screen, browser });
  const unlock = screen.getByRole("button", "Sign in");
  await screen.getByPlaceholder("Passkey").fill(secrets.get("local"));
  await unlock.tap();
  await expect(screen.getByRole("alert")).toContainText("Incorrect passkey");
  await expect(browser.locator(".dev-usage")).toHaveCount(0);
  await screen.getByPlaceholder("Passkey").fill(secrets.get("passkey"));
  await unlock.tap();
  await screen.getByRole("link", "Scoring rules").tap();
  await browser.locator(".settings-panel input[type=file]").setInputFiles(["samples/developer-usage-sample.json"]);
  await expect(browser.locator(".settings-panel__error")).toContainText("Import failed");
  await screen.getByLabel("Code Quality Grades row 1 label").fill("Excellent");
  await expect(screen.getByText("Saved to server")).toBeVisible();
  const saved = await browser.evaluate(async () => (await fetch(window.testApi + "/config")).json());
  expect(saved.codeQualityOptions[0].label).toBe("Excellent");
  expect(saved).not.toHaveProperty("usage");
  const label = screen.getByLabel("Code Quality Grades row 1 label");
  let writes = 0;
  await browser.route({ method: "PUT", url: "**/config" }, route => {
    writes++;
    return route.continue();
  });
  await browser.clock.pauseAt(await browser.evaluate(() => Date.now() + 60000));
  await label.fill("Unsaved draft");
  await expect(browser.locator(".sync-indicator")).toContainText("Saving");
  await screen.getByRole("button", "Sign out").tap();
  await expect(browser.locator(".dev-usage")).toHaveCount(0);
  expect(await browser.evaluate(() => localStorage.getItem("devEvalAdmin.v1"))).toBeNull();
  expect(await browser.evaluate(() => JSON.parse(localStorage.getItem("devEvalConfig.v1")).codeQualityOptions[0].label)).toBe("Excellent");
  await screen.getByRole("link", "Admin sign in").tap();
  await screen.getByPlaceholder("Passkey").fill(secrets.get("passkey"));
  await unlock.tap();
  await screen.getByRole("link", "Scoring rules").tap();
  await browser.clock.fastForward(1500);
  await expect(label).toHaveValue("Excellent");
  expect(writes).toBe(0);
});

test("scoring edits survive failed saves and retry only on request", async ({ app, screen, browser }) => {
  await openShared({ app, screen, browser });
  await screen.getByPlaceholder("Passkey").fill(secrets.get("passkey"));
  await screen.getByRole("button", "Sign in").tap();
  await screen.getByRole("link", "Scoring rules").tap();
  let attempts = 0;
  await browser.route({ method: "PUT", url: "**/config" }, route =>
    ++attempts === 1 ? route.fulfill({ status: 503, json: {} }) : route.continue());
  const label = screen.getByLabel("Code Quality Grades row 1 label");
  await label.fill("Pending grade");
  await expect(browser.locator(".toaster")).toContainText("still pending");
  await expect(label).toHaveValue("Pending grade");
  expect(attempts).toBe(1);
  await screen.getByRole("button", "Retry save").tap();
  await expect(browser.locator(".sync-indicator")).toContainText("Saved to server");
  await expect(browser.locator(".toaster")).toContainText("Scoring rules saved");
  await expect(browser.locator(".toaster")).not.toContainText("still pending");
  expect(attempts).toBe(2);
});

test("throttled authentication never opens private panels", async ({ app, screen, browser }) => {
  await browser.route("**/rh", route => route.fulfill({ status: 429, json: {} }));
  await openShared({ app, screen, browser });
  await screen.getByPlaceholder("Passkey").fill(secrets.get("passkey"));
  await screen.getByRole("button", "Sign in").tap();
  await expect(screen.getByRole("alert")).toContainText("Too many requests");
  await expect(browser.locator(".admin-login__form:invalid")).toHaveCount(1);
  await expect(browser.locator(".dev-usage")).toHaveCount(0);
});

test("conflicting saves preserve local edits and report stale settings", async ({ app, screen, browser }) => {
  await openShared({ app, screen, browser });
  await screen.getByPlaceholder("Passkey").fill(secrets.get("passkey"));
  await screen.getByRole("button", "Sign in").tap();
  await screen.getByRole("link", "Scoring rules").tap();
  await browser.route("**/config", route => route.fulfill({ status: 412, json: {} }));
  const label = screen.getByLabel("Code Quality Grades row 1 label");
  await label.fill("Local draft");
  await expect(browser.locator(".sync-indicator")).toContainText("Shared settings changed");
  await expect(label).toHaveValue("Local draft");
  await screen.getByRole("button", "Sign out").tap();
  await screen.getByRole("link", "Admin sign in").tap();
  await screen.getByPlaceholder("Passkey").fill(secrets.get("passkey"));
  await screen.getByRole("button", "Sign in").tap();
  await screen.getByRole("link", "Scoring rules").tap();
  await expect(label).toHaveValue("Outstanding");
  await expect(browser.locator(".sync-indicator")).toContainText("Shared settings changed");
});

test("revoked access returns the console to sign in", async ({ app, screen, browser }) => {
  await openShared({ app, screen, browser });
  await screen.getByPlaceholder("Passkey").fill(secrets.get("passkey"));
  await screen.getByRole("button", "Sign in").tap();
  await expect(screen.getByLabel("Search developers")).toBeVisible();
  await browser.route("**/developers", route => route.fulfill({ status: 401, json: {} }));
  await screen.getByRole("button", "Refresh").tap();
  await expect(screen.getByRole("heading", "Admin sign in")).toBeVisible();
  await expect(browser.locator("#developers, .admin-nav")).toHaveCount(0);
});

test("console routes gate all private tools and sign out removes access", async ({app, screen, browser}) => {
  await browser.addInitScript(() => { if (location.protocol === "http:") window.testApi = "/api/" + crypto.randomUUID(); });
  await app.open("/#admin/reports");
  await expect(screen.getByRole("heading", "Admin sign in")).toBeVisible();
  const privateTools = browser.locator("#developers, .settings-panel, .dev-usage, .bulk-io, .history, .holiday-manager, .admin-nav");
  await expect(privateTools).toHaveCount(0);
  await screen.getByPlaceholder("Passkey").fill(secrets.get("passkey"));
  await screen.getByRole("button", "Sign in").tap();
  await expect(screen.getByRole("heading", "Report archive")).toBeVisible();
  await screen.getByRole("link", "Holiday calendar").tap();
  await expect(browser.locator(".holiday-manager")).toBeVisible();
  await screen.getByRole("link", "Import & export").tap();
  await expect(browser.locator(".bulk-io")).toBeVisible();
  await screen.getByRole("button", "Sign out").tap();
  await expect(screen.getByRole("link", "Admin sign in")).toBeVisible();
  await expect(privateTools).toHaveCount(0);
  await expect(screen.getByRole("tab", "Admin")).toHaveCount(0);
  await browser.evaluate(() => { location.hash = "admin/usage"; });
  await expect(screen.getByRole("heading", "Admin sign in")).toBeVisible();
  await expect(privateTools).toHaveCount(0);
});
