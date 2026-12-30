import { test } from "@e2e-dev/web";
import { expect, secrets } from "e2e";

async function openShared({ app, screen, browser }) {
  await browser.addInitScript(() => { if (location.protocol === "http:") window.testApi = "/api/" + crypto.randomUUID(); });
  await app.open("/");
  await screen.getByRole("tab", "Admin").tap();
  await screen.getByRole("button", "Unlock to edit").tap();
}

test("local editing requires separate setup, confirmation and unlock after reload", async ({ app, screen, browser }) => {
  await app.open("/");
  const admin = screen.getByRole("tab", "Admin");
  const prompt = screen.getByRole("button", "Unlock to edit");
  await admin.tap();
  await prompt.tap();
  await screen.getByLabel("New local passphrase").fill(secrets.get("local"));
  await screen.getByLabel("Confirm passphrase").fill(secrets.get("passkey"));
  const create = screen.getByRole("button", "Create and unlock");
  await create.tap();
  await expect(screen.getByRole("alert")).toContainText("do not match");
  await screen.getByLabel("Confirm passphrase").fill(secrets.get("local"));
  await create.tap();
  await expect(screen.getByRole("button", "Lock editing")).toBeVisible();
  await browser.reload();
  await admin.tap();
  await prompt.tap();
  await screen.getByLabel("Local passphrase").fill(secrets.get("passkey"));
  await screen.getByRole("button", "Unlock").tap();
  await expect(screen.getByRole("alert")).toContainText("Incorrect local passphrase");
  await screen.getByLabel("Local passphrase").fill(secrets.get("local"));
  await screen.getByRole("button", "Unlock").tap();
  await expect(screen.getByRole("button", "Lock editing")).toBeVisible();
});

test("shared editing requires Worker acceptance and keeps usage out of public settings", async ({ app, screen, browser }) => {
  await openShared({ app, screen, browser });
  const unlock = screen.getByRole("button", "Unlock");
  await screen.getByPlaceholder("Passkey").fill(secrets.get("local"));
  await unlock.tap();
  await expect(screen.getByRole("alert")).toContainText("Incorrect passkey");
  await expect(browser.locator(".dev-usage")).toHaveCount(0);
  await screen.getByPlaceholder("Passkey").fill(secrets.get("passkey"));
  await unlock.tap();
  await expect(browser.locator(".dev-usage")).toBeVisible();
  await screen.getByRole("button", "View rules").tap();
  await browser.locator(".settings-panel input[type=file]").setInputFiles(["samples/developer-usage-sample.json"]);
  await expect(browser.locator(".settings-panel__error")).toContainText("Import failed");
  await screen.getByLabel("Code Quality Grades row 1 label").fill("Excellent");
  await expect(screen.getByText("Saved to server")).toBeVisible();
  const saved = await browser.evaluate(async () => (await fetch(window.testApi + "/config")).json());
  expect(saved.codeQualityOptions[0].label).toBe("Excellent");
  expect(saved).not.toHaveProperty("usage");
  await screen.getByRole("button", "Lock editing").tap();
  await expect(browser.locator(".dev-usage")).toHaveCount(0);
  expect(await browser.evaluate(() => localStorage.getItem("devEvalAdmin.v1"))).toBeNull();
});

test("throttled authentication never opens private panels", async ({ app, screen, browser }) => {
  await browser.route("**/rh", route => route.fulfill({ status: 429, json: {} }));
  await openShared({ app, screen, browser });
  await screen.getByPlaceholder("Passkey").fill(secrets.get("passkey"));
  await screen.getByRole("button", "Unlock").tap();
  await expect(screen.getByRole("alert")).toContainText("Too many requests");
  await expect(browser.locator(".dev-usage")).toHaveCount(0);
});

test("conflicting saves preserve local edits and report stale settings", async ({ app, screen, browser }) => {
  await openShared({ app, screen, browser });
  await screen.getByPlaceholder("Passkey").fill(secrets.get("passkey"));
  await screen.getByRole("button", "Unlock").tap();
  await expect(browser.locator(".dev-usage")).toBeVisible();
  await browser.route("**/config", route => route.fulfill({ status: 412, json: {} }));
  await screen.getByRole("button", "View rules").tap();
  const label = screen.getByLabel("Code Quality Grades row 1 label");
  await label.fill("Local draft");
  await expect(browser.locator(".sync-indicator")).toContainText("Shared settings changed");
  await expect(label).toHaveValue("Local draft");
});
