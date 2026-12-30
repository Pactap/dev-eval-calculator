import { test } from "@e2e-dev/web";
import { expect, secrets } from "e2e";

const pool = [
  { date: "2026-12-28", label: "Winter Day" },
  { date: "2026-12-29", label: "Second Day" },
  { date: "2027-01-04", label: "New Year Day" },
];

async function claim({ browser, app, screen }, shared = false) {
  await browser.addInitScript(({ pool, shared }) => {
    if (location.protocol !== "http:") return;
    if (shared) window.testApi = "/api/" + crypto.randomUUID();
    localStorage.setItem("devEvalConfig.v1", JSON.stringify({ restrictedHolidayPool: pool }));
  }, { pool, shared });
  await app.open("/");
  if (shared) {
    await screen.getByRole("link", "Admin sign in").tap();
    await screen.getByPlaceholder("Passkey").fill(secrets.get("passkey"));
    await screen.getByRole("button", "Sign in", { exact: true }).tap();
    await expect(screen.getByRole("button", "Sign out")).toBeVisible();
    await screen.getByRole("button", "Add developer").tap();
    for (const [label, value] of Object.entries({
      "First name": "Test", "Last name": "Developer", "Employee ID": "TEST101", "Email ID": "TEST101@example.test",
      "Designation": "Developer", "Date of joining": "2022-01-01",
    })) await screen.getByLabel(label).first().fill(value);
    await screen.getByRole("button", "Save developer").tap();
    await expect(browser.locator("#developers")).toContainText("Saved ");
    await screen.getByRole("link", "Back to calculator").tap();
    await screen.getByRole("combobox", "Select developer").fill("TEST101");
    await screen.getByRole("option", /TEST101/).tap();
  } else {
    await screen.getByRole("link", "Admin sign in").tap();
    await screen.getByLabel("New local passphrase").fill(secrets.get("local"));
    await screen.getByLabel("Confirm passphrase").fill(secrets.get("local"));
    await screen.getByRole("button", "Create and sign in").tap();
    await expect(screen.getByRole("button", "Sign out")).toBeVisible();
    await screen.getByRole("link", "Back to calculator").tap();
    await screen.getByLabel("Employee ID *").fill("TEST101");
  }
  await browser.locator(".quarter-config input[type=date]").first().fill("2026-12-28");
  await browser.locator("article input[type=date]").first().fill("2026-12-28");
  await browser.locator("article input[type=date]").last().fill("2026-12-31");
  await browser.locator("article select").selectOption({ value: pool[0].date });
  await expect(browser.locator(".nw-chip--accent")).toContainText("Winter Day");
}

test("removing a sprint releases its yearly quota", async ({ app, browser, screen }) => {
  await claim({ app, browser, screen });
  await screen.getByRole("button", "Add sprint").tap();
  await screen.getByRole("button", "Remove").first().tap();
  await expect(screen.getByRole("article")).toHaveCount(1);
  const ledger = await browser.evaluate(() => JSON.parse(localStorage.getItem("rhLedger.v1")));
  expect(ledger).toEqual({});
});

test("date edits cannot strand a holiday outside its sprint", async ({ app, browser, screen }) => {
  await claim({ app, browser, screen });
  await browser.locator("article input[type=date]").first().fill("2026-12-29");
  await expect(browser.locator("article input[type=date]").first()).toHaveValue("2026-12-28");
  await expect(screen.getByText(/clear the restricted holiday/i).first()).toBeVisible();
});

test("Active rules scopes holiday totals and eligibility to the period, including both ends", async ({ app, browser, screen }) => {
  const year = new Date().toLocaleDateString("sv-SE", { timeZone: "Asia/Kolkata" }).slice(0, 4);
  const config = {
    holidays: ["2026-01-01", "2026-12-31", "2027-01-02", "2027-01-26"],
    restrictedHolidayPool: [...pool, { date: "2027-01-03", label: "Weekend" }],
  };
  await browser.addInitScript(c => {
    if (location.protocol === "http:") localStorage.setItem("devEvalConfig.v1", JSON.stringify(c));
  }, config);
  await app.open("/");
  const calendar = browser.locator(".config-glance__calendar");
  const counts = browser.locator(".config-glance__calendar .config-glance__v");
  await expect(calendar).toContainText(year);
  await expect(counts.first()).toHaveText(String(config.holidays.filter(d => d.startsWith(year)).length));
  await expect(counts.last()).toHaveText(String(config.restrictedHolidayPool.filter(e => e.date.startsWith(year)).length));
  await screen.getByLabel("Evaluation Start Date *").fill("2026-12-31");
  const end = screen.getByLabel("Evaluation End Date *");
  await end.fill("2027-01-04");
  await expect(calendar).toContainText("Dec 31 2026");
  await expect(calendar).toContainText("Jan 4 2027");
  await expect(counts.first()).toHaveText("2");
  await expect(counts.last()).toHaveText("2");
  await expect(calendar).toContainText("1 on weekdays");
  await expect(calendar).toContainText("1 eligible");
  await end.fill("2026-12-30");
  await expect(counts).toHaveCount(0);
  await expect(calendar).toContainText("Check evaluation dates");
});

test("availability lists one holiday from each calendar year", async ({ app, browser, screen }) => {
  await claim({ app, browser, screen });
  await screen.getByRole("button", "Add sprint").tap();
  await browser.locator("article input[type=date]").last().fill("2027-01-08");
  await browser.locator("article select").last().selectOption({ value: pool[2].date });
  await expect(browser.locator(".availability")).toContainText("New Year Day");
  await expect(browser.locator(".availability")).toContainText("Winter Day");
});

test("shared release failure retains usage and reports the error", async ({ app, browser, screen }) => {
  await claim({ app, browser, screen }, true);
  await browser.route("**/rh/release", route => route.fulfill({ status: 503, json: {} }));
  await screen.getByRole("link", "Admin console").tap();
  await screen.getByRole("link", "Holiday usage").tap();
  await browser.locator(".dev-usage button").last().tap();
  await expect(browser.locator(".dev-usage")).toContainText("503");
  await expect(browser.locator(".dev-usage tbody")).toContainText("TEST101");
});

test("shared claim failure preserves the original entry", async ({ app, browser, screen }) => {
  await claim({ app, browser, screen }, true);
  await browser.route("**/rh/claim", route => JSON.parse(route.request.postData).entry.date === pool[1].date
    ? route.fulfill({ status: 503, json: {} }) : route.continue());
  await browser.locator("article select").selectOption({ value: pool[1].date });
  await expect(screen.getByText(/503/).first()).toBeVisible();
  await screen.getByRole("link", "Admin console").tap();
  await screen.getByRole("link", "Holiday usage").tap();
  await expect(browser.locator(".dev-usage tbody select")).toHaveValue(pool[0].date);
});

test("shared move and removal update usage under the recorded ID", async ({ app, browser, screen }) => {
  await claim({ app, browser, screen }, true);
  await browser.locator("article select").selectOption({ value: pool[1].date });
  await expect(browser.locator(".nw-chip--accent")).toContainText("Second Day");
  await screen.getByRole("link", "Admin console").tap();
  await screen.getByRole("link", "Holiday usage").tap();
  await expect(browser.locator(".dev-usage tbody select")).toHaveValue(pool[1].date);
  await screen.getByRole("link", "Back to calculator").tap();
  await expect(browser.locator("#rd-empId")).toHaveCount(0);
  await screen.getByRole("button", "Add sprint").tap();
  await screen.getByRole("button", "Remove").first().tap();
  await expect(screen.getByRole("article")).toHaveCount(1);
  await screen.getByRole("link", "Admin console").tap();
  await screen.getByRole("link", "Holiday usage").tap();
  await expect(browser.locator(".dev-usage")).toContainText("0 records");
});

test("failed release keeps the sprint and its holiday", async ({ app, browser, screen }) => {
  await claim({ app, browser, screen }, true);
  await screen.getByRole("button", "Add sprint").tap();
  await browser.route("**/rh/release", route => route.fulfill({ status: 503, json: {} }));
  await screen.getByRole("button", "Remove").first().tap();
  await expect(screen.getByRole("alert")).toContainText("503");
  await expect(screen.getByRole("article")).toHaveCount(2);
  await expect(browser.locator(".nw-chip--accent")).toContainText("Winter Day");
});

test("failed config read warns instead of seeding shared settings", async ({ app, browser, screen }) => {
  await browser.route("**/config", route => route.fulfill({ status: 503, json: {} }));
  await browser.addInitScript(() => { window.testApi = "/api/test"; });
  await app.open("/");
  await expect(screen.getByText(/using this browser's saved configuration/i)).toBeVisible();
});
