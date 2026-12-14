// FR-REXT Filament E2E screenshots — headless chromium via playwright-core.
// Flow: login → token list → create modal → one-time notification → revoke.
import { createRequire } from "node:module";
import { writeFileSync, mkdirSync } from "node:fs";

const req = createRequire("/home/frankent/trycatch/lineoa-v2-app/package.json");
const { chromium } = req("playwright-core");

const BASE = "http://127.0.0.1:8001";
const OUT = process.argv[2] || "/tmp/opencode/shots";
mkdirSync(OUT, { recursive: true });

const shot = (page, name) =>
  page.screenshot({ path: `${OUT}/${name}.png`, fullPage: false });

const log = (...a) => console.log("[shot]", ...a);

const browser = await chromium.launch({
  executablePath: "/home/frankent/.cache/ms-playwright/chromium-1255/chrome-linux64/chrome",
  args: ["--no-sandbox", "--disable-dev-shm-usage"],
});
const page = await browser.newPage({ viewport: { width: 1440, height: 900 }, deviceScaleFactor: 2 });

try {
  // ---- 01 login -----------------------------------------------------------
  await page.goto(`${BASE}/admin/login`, { waitUntil: "domcontentloaded" });
  await page.waitForSelector("#data\\.login", { timeout: 15000 });
  await page.fill("#data\\.login", "root");
  await page.fill("#data\\.password", "Password123!");
  await shot(page, "01-login");
  await page.click('button:has-text("Sign in")');
  await page.waitForURL((u) => !u.pathname.includes("/login"), { timeout: 20000 });
  log("after login:", page.url());

  // ---- 02 list ------------------------------------------------------------
  await page.goto(`${BASE}/admin/room-export-tokens`, { waitUntil: "domcontentloaded" });
  await page.waitForSelector("table tbody tr", { timeout: 15000 });
  await shot(page, "02-list");
  log("rows:", await page.locator("table tbody tr").count());

  // ---- 03 create modal ----------------------------------------------------
  await page.click('button:has-text("ออก export token")');
  await page.waitForSelector("[id='mountedTableActionsData.0.name']", { timeout: 15000 });
  await page.waitForTimeout(500);
  await shot(page, "03-create-modal");

  // ---- room select (choices.js) --------------------------------------------
  await page.click(".choices[role=combobox]");
  await page.waitForTimeout(400);
  await page.locator(".choices__item--choice").filter({ hasText: "Engineering" }).first().click();
  await page.waitForTimeout(300);
  log("room picked:", await page.locator(".choices__list--single").innerText());

  // ---- name ----------------------------------------------------------------
  await page.fill("[id='mountedTableActionsData.0.name']", "filament proof token");
  await page.waitForTimeout(200);
  await shot(page, "04-create-filled");

  // ---- submit -> one-time notification -------------------------------------
  await page.click("button:has-text('ออก token')");
  await page.waitForSelector("text=บันทึก token นี้ทันที", { timeout: 20000 });
  await page.waitForTimeout(600);
  await shot(page, "05-notification");
  const bodyText = await page.evaluate(() => document.body.innerText);
  const m = bodyText.match(/rex_[0-9a-f]{64}/);
  log("plaintext captured:", m ? m[0].slice(0, 12) + "…" : "NONE");
  if (m) writeFileSync(`${OUT}/token.txt`, m[0] + "\n");

  // ---- 06 list after (new row active) --------------------------------------
  await page.keyboard.press("Escape");
  await page.waitForTimeout(300);
  await page.goto(`${BASE}/admin/room-export-tokens`, { waitUntil: "domcontentloaded" });
  await page.waitForSelector("table tbody tr", { timeout: 15000 });
  await shot(page, "06-list-after-issue");
  log("rows after issue:", await page.locator("table tbody tr").count());

  // ---- 07 revoke the new token ---------------------------------------------
  const row = page.locator("table tbody tr").filter({ hasText: "filament proof token" }).first();
  await row.locator("button:has-text('Revoke')").click();
  await page.waitForSelector("text=Token นี้จะอ่านห้องไม่ได้อีก", { timeout: 10000 });
  await page.waitForTimeout(400);
  await shot(page, "07-revoke-confirm");
  await page.locator("button:has-text('Confirm')").last().click();
  await page.waitForTimeout(1500);
  await page.goto(`${BASE}/admin/room-export-tokens`, { waitUntil: "domcontentloaded" });
  await page.waitForSelector("table tbody tr", { timeout: 15000 });
  await shot(page, "08-revoked");
  const revText = await page.evaluate(() => document.body.innerText);
  log("revoked state visible:", /Revoked/.test(revText));
} catch (e) {
  log("FAILED:", e.message.slice(0, 300));
  const diag = await page.evaluate(() => JSON.stringify({
    url: location.href, title: document.title,
    inputs: [...document.querySelectorAll("input")].map((i) => i.id || i.type),
    btns: [...document.querySelectorAll("button")].filter((b) => b.offsetParent).map((b) => b.textContent.trim().slice(0, 25)).slice(0, 25),
    bodyLen: document.body.innerHTML.length,
  })).catch((x) => "diag-err " + x.message);
  log("DIAG:", diag);
  await shot(page, "99-failure").catch(() => {});
  writeFileSync(`${OUT}/failure.txt`, String(e.stack || e) + "\n\nDIAG: " + diag);
}

await browser.close();
log("done");