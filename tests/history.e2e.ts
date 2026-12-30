import { test } from "@e2e-dev/web";
import { expect, secrets } from "e2e";
import { readFileSync } from "node:fs";

async function unlock({ app, screen, browser }) {
  await browser.addInitScript(() => {
    if (location.protocol === "http:") window.testApi = "/api/" + crypto.randomUUID();
  });
  await app.open("/");
  await screen.getByRole("link", "Admin sign in").tap();
  await screen.getByPlaceholder("Passkey").fill(secrets.get("passkey"));
  await screen.getByRole("button", "Sign in", { exact: true }).tap();
  await expect(screen.getByRole("button", "Sign out")).toBeVisible();
}

async function add(screen, browser, id) {
  await screen.getByRole("button", "Add developer").tap();
  for (const [label, value] of Object.entries({
    "First name": "Asha", "Last name": "Rao", "Employee ID": id, "Email ID": id + "@example.test",
    "Designation": "Developer", "Date of joining": "2022-01-01",
  })) await screen.getByLabel(label).first().fill(value);
  if (id === "ABS002") await screen.getByLabel("I reviewed these records").tap();
  await screen.getByRole("button", "Save developer").tap();
  await expect(browser.locator("#developers")).toContainText("Saved ");
}

test("shared directory keeps matching names distinct and clears private data on lock", async ({ app, screen, browser }) => {
  await unlock({ app, screen, browser });
  await add(screen, browser, "ABS001");
  await add(screen, browser, "ABS002");
  await screen.getByRole("link", "Back to calculator").tap();
  await expect(browser.locator("#rd-empId")).toHaveCount(0);
  await screen.getByRole("combobox", "Select developer").fill("ABS002");
  await screen.getByRole("option", /ABS002/).tap();
  const picker = screen.getByRole("combobox", "Select developer");
  const evaluating = await picker.inputValue();
  await screen.getByRole("link", "Admin console").tap();
  await screen.getByRole("link", "Holiday usage").tap();
  await picker.fill("ABS001");
  await screen.getByRole("option", /ABS001/).tap();
  await expect(browser.locator(".switch-developer")).toHaveCount(0);
  await screen.getByRole("link", "Back to calculator").tap();
  await expect(picker).toHaveValue(evaluating);
  await screen.getByRole("button", "Sign out").tap();
  await expect(screen.getByRole("link", "Admin sign in")).toBeVisible();
  await expect(browser.locator("#rd-empId")).toHaveValue("");
  await expect(browser.locator("body")).not.toContainText("Asha");
  expect(await browser.evaluate(() => JSON.stringify(localStorage))).not.toContain("ABS002");
});

test("a sprint original survives retries and can supply one official period", async ({ app, screen, browser }) => {
  await unlock({ app, screen, browser });
  await add(screen, browser, "ABS003");
  await screen.getByRole("link", "Back to calculator").tap();
  await screen.getByRole("combobox", "Select developer").fill("ABS003");
  await screen.getByRole("option", /ABS003/).tap();
  await screen.getByLabel("Evaluation Start Date *").fill("2025-01-06");
  await screen.getByLabel("Evaluation End Date *").fill("2025-01-10");
  await screen.getByLabel("Financial quarter *").selectOption({ index: 1 });
  await screen.getByRole("button", "Lock").first().tap();
  await screen.getByLabel("Completed").first().fill("30");
  await browser.locator("article button").first().tap();
  await screen.getByRole("button", "Reports", { exact: true }).tap();
  await screen.getByRole("radio", "Provisional").tap();
  await browser.locator(".sprint-scope select").selectOption({ index: 1 });
  const issue = async () => {
    await screen.getByRole("button", "Export PDF").tap();
    await screen.getByRole("button", "Admin", { exact: true }).tap();
    await screen.getByLabel("Admin passkey").fill(secrets.get("passkey"));
    await screen.getByRole("button", "Continue").tap();
    return browser.waitForDownload(() => screen.getByRole("button", "Save and download").tap(), { timeout: 45000 });
  };
  await screen.getByRole("button", "Export PDF").tap();
  const guest = await browser.waitForDownload(() => screen.getByRole("button", "General user").tap(), { timeout: 45000 });
  expect(guest.suggestedFilename).not.toContain("-v1-");
  const first = await issue();
  const bytes = readFileSync(first.absolutePath);
  const retry = await issue();
  expect(readFileSync(retry.absolutePath).equals(bytes)).toBe(true);
  await expect(screen.getByText(/Already archived/)).toBeVisible();
  await screen.getByRole("button", "Report history").tap();
  const download = screen.getByRole("button", /Download PDF/i);
  await expect(download).toHaveCount(1);
  const original = await browser.waitForDownload(() => download.tap());
  expect(readFileSync(original.absolutePath).equals(bytes)).toBe(true);
  await screen.getByRole("button", /Approve sprint/i).tap();
  await screen.getByRole("button", "Confirm decision").tap();
  await screen.getByRole("button", /Confirm sprint set/i).tap();
  await screen.getByRole("button", "Confirm decision").tap();
  await expect(browser.locator("body")).toContainText("Official");
  await screen.getByRole("link", "Back to calculator").tap();
  await screen.getByRole("radio", "Full evaluation").tap();
  await issue();
  await screen.getByRole("button", "Report history").tap();
  await expect(download).toHaveCount(2);
  await screen.getByRole("button", /Confirm full report/i).tap();
  await screen.getByLabel("Reason").fill("Reviewed and chose the full document");
  await screen.getByRole("button", "Confirm decision").tap();
  await expect(browser.locator("body")).toContainText("Reviewed and chose the full document");
});

test("a general workspace can authenticate at export and save under the matching ID", async ({ app, browser, screen }) => {
  await unlock({ app, browser, screen });
  await add(screen, browser, "ABS007");
  await screen.getByRole("button", "Sign out").tap();
  await expect(screen.getByRole("link", "Admin sign in")).toBeVisible();
  await screen.getByLabel("Employee ID *").fill("abs-007");
  await screen.getByLabel("Evaluation Start Date *").fill("2025-01-06");
  await screen.getByLabel("Evaluation End Date *").fill("2025-01-10");
  await screen.getByLabel("Financial quarter *").selectOption({ index: 1 });
  await screen.getByRole("button", "Lock").first().tap();
  await screen.getByLabel("Completed").first().fill("28");
  await screen.getByRole("button", "Reports").tap();
  await screen.getByRole("button", "Export PDF").tap();
  await screen.getByRole("button", "Admin", { exact: true }).tap();
  await expect(browser.locator("dialog")).not.toContainText("Asha");
  await screen.getByLabel("Admin passkey").fill(secrets.get("passkey"));
  await screen.getByRole("button", "Continue").tap();
  await expect(screen.getByRole("button", "Save and download")).toBeDisabled();
  await browser.locator("dialog [role=combobox]").fill("ABS007");
  await screen.getByRole("option", /ABS007/).tap();
  const issued = await browser.waitForDownload(() => screen.getByRole("button", "Save and download").tap(), { timeout: 45000 });
  expect(issued.suggestedFilename).toContain("-v1-");
  await screen.getByRole("button", "Report history").tap();
  await expect(browser.locator(".history__list")).toContainText("Draft");
  await expect(screen.getByRole("button", "Confirm full report")).toHaveCount(0);
});
