/**
 * Phase 20 browser E2E: real Vite frontend + real FastAPI/MongoDB backend.
 *
 * Prerequisites:
 * - Backend running with a disposable database and CORS allowing the frontend.
 * - Frontend dev server running with VITE_API_BASE_URL pointing at that backend.
 * - Microsoft Edge or Chrome installed (playwright-core does not download one).
 *
 * Usage (PowerShell, from frontend/):
 *   $env:E2E_BASE_URL = "http://127.0.0.1:5173"
 *   $env:E2E_BROWSER_PATH = "C:\Program Files (x86)\Microsoft\Edge\Application\msedge.exe"
 *   node e2e/phase20-journey.mjs
 *
 * The admin smoke step is optional and only runs when E2E_ADMIN_EMAIL and
 * E2E_ADMIN_PASSWORD are set to an existing admin account.
 */

import assert from "node:assert/strict";
import { chromium } from "playwright-core";

const BASE = process.env.E2E_BASE_URL ?? "http://127.0.0.1:5173";
const BROWSER =
  process.env.E2E_BROWSER_PATH ??
  "C:\\Program Files (x86)\\Microsoft\\Edge\\Application\\msedge.exe";
const ADMIN_EMAIL = process.env.E2E_ADMIN_EMAIL ?? "";
const ADMIN_PASSWORD = process.env.E2E_ADMIN_PASSWORD ?? "";
const PASSWORD = "E2ePass123!";
const stamp = Date.now();
const EMAIL = `phase20.e2e.${stamp}@example.com`;
const APPLIANCE = `Phase 20 Browser AC ${stamp}`;
const TASK = `Phase 20 filter clean ${stamp}`;
const WARRANTY = `Phase 20 Warranty ${stamp}`;

const checks = [];
function pass(label) {
  checks.push(label);
  console.log(`PASS ${label}`);
}

function isoDate(offsetDays) {
  const date = new Date();
  date.setUTCDate(date.getUTCDate() + offsetDays);
  return date.toISOString().slice(0, 10);
}

async function visible(locator, label, timeout = 30_000) {
  await locator.waitFor({ state: "visible", timeout });
  pass(label);
}

function watchConsole(page, failures) {
  page.on("console", (message) => {
    if (message.type() === "error") {
      failures.push(`console: ${message.text()}`);
    }
  });
  page.on("pageerror", (error) => {
    failures.push(`pageerror: ${error.message}`);
  });
  page.on("requestfailed", (request) => {
    const reason = request.failure()?.errorText ?? "unknown";
    if (reason !== "net::ERR_ABORTED") {
      failures.push(`requestfailed: ${request.url()} (${reason})`);
    }
  });
}

async function registerAndCreateRecords(browser) {
  const context = await browser.newContext({ viewport: { width: 1280, height: 900 } });
  const page = await context.newPage();
  const failures = [];
  watchConsole(page, failures);

  await page.goto(`${BASE}/register`, { waitUntil: "networkidle" });
  await page.locator("#register-name").fill("Phase Twenty Browser");
  await page.locator("#register-email").fill(EMAIL);
  await page.locator("#register-password").fill(PASSWORD);
  await page.locator("#register-confirm").fill(PASSWORD);
  await page.getByRole("button", { name: "Create account" }).click();
  await visible(
    page.getByRole("heading", { level: 1, name: /welcome back, phase/i }),
    "register then land on dashboard",
  );

  // Mobile navigation smoke check.
  await page.setViewportSize({ width: 390, height: 844 });
  await page.getByRole("button", { name: "Open navigation" }).click();
  const nav = page.getByRole("dialog", { name: "Navigation" });
  await visible(nav, "mobile navigation opens");
  await nav.getByRole("link", { name: "Appliances", exact: true }).click();
  await visible(
    page.getByRole("heading", { level: 1, name: "Appliances" }),
    "mobile navigation reaches appliances",
  );
  await page.setViewportSize({ width: 1280, height: 900 });

  // Appliance create.
  await page.getByRole("button", { name: "Add appliance" }).first().click();
  const applianceDialog = page.getByRole("dialog", { name: "Add appliance" });
  await applianceDialog.locator("#appliance-name").fill(APPLIANCE);
  await applianceDialog.locator("#appliance-category").selectOption("air_conditioner");
  await applianceDialog.getByRole("button", { name: "Add appliance" }).click();
  await visible(page.getByText(APPLIANCE, { exact: true }).first(), "appliance created");

  // Diagnosis create with hazardous input -> deterministic safety-only result.
  await page.getByRole("link", { name: "Diagnoses", exact: true }).click();
  await visible(
    page.getByRole("heading", { level: 1, name: "Diagnosis history" }),
    "diagnosis history opens",
  );
  await page.getByRole("link", { name: "New diagnosis" }).click();
  await visible(
    page.getByRole("heading", { level: 1, name: "New diagnosis" }),
    "new diagnosis flow opens",
  );
  await page.locator("#diagnosis-appliance").selectOption({ index: 1 });
  await page.getByRole("button", { name: "Continue" }).click();
  await page
    .locator("#diagnosis-symptoms")
    .fill("Smoke and a burning smell are coming from the air conditioner.");
  await page.getByRole("button", { name: "Analyze symptoms" }).click();
  await visible(
    page.getByRole("heading", { level: 1, name: "Diagnosis result" }),
    "hazardous diagnosis saves a result",
  );
  await visible(page.getByText("Deterministic safety-only guidance"), "safety-only label shown");
  await visible(page.getByText("Emergency", { exact: true }).first(), "emergency urgency shown");

  await page.getByRole("button", { name: "Yes, helpful" }).click();
  await page.getByRole("button", { name: "Send feedback" }).click();
  await visible(page.getByText("Feedback recorded"), "diagnosis feedback saved");
  await page.getByRole("link", { name: "Back to diagnosis history" }).click();
  await visible(
    page.getByText(/Smoke and a burning smell/i).first(),
    "diagnosis appears in history",
  );

  // Maintenance create + complete.
  await page.getByRole("link", { name: "Maintenance", exact: true }).click();
  await visible(
    page.getByRole("heading", { level: 1, name: "Maintenance" }),
    "maintenance planner opens",
  );
  await page.getByRole("button", { name: "Add task" }).first().click();
  const taskDialog = page.getByRole("dialog", { name: "Add maintenance task" });
  await taskDialog.locator("#maintenance-title").fill(TASK);
  await taskDialog.locator("#maintenance-due-date").fill(isoDate(10));
  await taskDialog.locator("#maintenance-appliance").selectOption({ index: 1 });
  await taskDialog.getByRole("button", { name: "Add task" }).click();
  await visible(page.getByText(TASK, { exact: true }).first(), "maintenance task created");
  await page.getByRole("button", { name: `Complete ${TASK}` }).click();
  const completeDialog = page.getByRole("dialog", { name: "Mark this task complete?" });
  await completeDialog.getByRole("button", { name: "Mark complete" }).click();
  await visible(page.getByText("Task completed"), "maintenance task completed");

  // Warranty create.
  await page.getByRole("link", { name: "Warranties", exact: true }).click();
  await visible(
    page.getByRole("heading", { level: 1, name: "Warranties" }),
    "warranty tracking opens",
  );
  await page.getByRole("button", { name: "Add warranty" }).first().click();
  const warrantyDialog = page.getByRole("dialog", { name: "Add warranty" });
  await warrantyDialog.locator("#warranty-provider").fill(WARRANTY);
  await warrantyDialog.locator("#warranty-appliance").selectOption({ index: 1 });
  await warrantyDialog.locator("#warranty-starts-on").fill(isoDate(-30));
  await warrantyDialog.locator("#warranty-expires-on").fill(isoDate(30));
  await warrantyDialog.getByRole("button", { name: "Add warranty" }).click();
  await visible(page.getByText(WARRANTY, { exact: true }).first(), "warranty created");
  await page.getByRole("link", { name: "Details" }).first().click();
  await visible(
    page.getByRole("heading", { level: 1, name: WARRANTY }),
    "warranty detail opens",
  );

  // Directory loads from the real API (empty or populated, never fabricated).
  await page.getByRole("link", { name: "Technicians", exact: true }).click();
  await visible(
    page.getByRole("heading", { level: 1, name: "Technicians" }),
    "technician directory opens",
  );

  // Dashboard reflects the created records.
  await page.getByRole("link", { name: "Dashboard", exact: true }).click();
  await visible(
    page.getByRole("heading", { level: 1, name: /welcome back, phase/i }),
    "dashboard reloads with records",
  );
  await visible(page.getByText("1", { exact: true }).first(), "dashboard stats are populated");

  assert.deepEqual(failures, [], `Browser console/network errors:\n${failures.join("\n")}`);
  pass("no browser console, page, or request errors");
  await context.close();
  return EMAIL;
}

async function adminSmoke(browser) {
  if (!ADMIN_EMAIL || !ADMIN_PASSWORD) {
    console.log("SKIP admin smoke (E2E_ADMIN_EMAIL/E2E_ADMIN_PASSWORD not set)");
    return;
  }
  const context = await browser.newContext({ viewport: { width: 1280, height: 900 } });
  const page = await context.newPage();
  const failures = [];
  watchConsole(page, failures);

  await page.goto(`${BASE}/login`, { waitUntil: "networkidle" });
  await page.locator("#login-email").fill(ADMIN_EMAIL);
  await page.locator("#login-password").fill(ADMIN_PASSWORD);
  await page.getByRole("button", { name: "Sign in" }).click();
  await visible(
    page.getByRole("heading", { level: 1, name: /welcome back/i }),
    "admin signs in",
  );
  // Navigate inside the SPA: a full reload intentionally clears the in-memory token.
  await page.getByRole("link", { name: "Admin", exact: true }).click();
  await visible(page.getByRole("heading", { level: 1, name: "Admin" }), "admin dashboard opens");
  await visible(page.getByRole("tab", { name: "Overview" }), "admin overview tab renders");
  await page.getByRole("tab", { name: "Users" }).click();
  await visible(
    page.getByText("Minimal user management"),
    "admin users panel loads real users",
  );
  await page.getByRole("tab", { name: "Feedback" }).click();
  await visible(page.getByText("Feedback review"), "admin feedback panel loads real feedback");
  await page.getByRole("tab", { name: "Technicians" }).click();
  await visible(
    page.getByText("Technician directory management"),
    "admin technician panel loads real entries",
  );
  await page.getByRole("tab", { name: "Audit log" }).click();
  await visible(page.getByText("Audit context"), "admin audit panel opens");

  assert.deepEqual(failures, [], `Admin browser errors:\n${failures.join("\n")}`);
  pass("admin browser flow has no console/network errors");
  await context.close();
}

const browser = await chromium.launch({ executablePath: BROWSER, headless: true });
try {
  const email = await registerAndCreateRecords(browser);
  console.log(`Created disposable E2E account: ${email}`);
  await adminSmoke(browser);
  console.log(`\nALL ${checks.length} BROWSER E2E CHECKS PASSED`);
} finally {
  await browser.close();
}
