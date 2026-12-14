import { createRequire } from "module";
import { mkdirSync } from "fs";

const require = createRequire("/home/frankent/trycatch/lineoa-v2-app/package.json");
const { chromium } = require("playwright-core");

const BASE = "http://127.0.0.1:8001";
const OUT = process.argv[2] || "/tmp/opencode/guide-shots";
mkdirSync(OUT, { recursive: true });

const log = (...a) => console.log("[shot]", ...a);
const browser = await chromium.launch({
  executablePath: "/home/frankent/.cache/ms-playwright/chromium-1255/chrome-linux64/chrome",
  args: ["--no-sandbox", "--disable-dev-shm-usage"],
});
const page = await browser.newPage({ viewport: { width: 1440, height: 900 }, deviceScaleFactor: 2 });

try {
  // ---- login (session, root system admin) ----------------------------------
  await page.goto(`${BASE}/admin/login`, { waitUntil: "domcontentloaded" });
  await page.waitForSelector("#data\\.login", { timeout: 15000 });
  await page.fill("#data\\.login", "root");
  await page.fill("#data\\.password", "Password123!");
  await page.click('button:has-text("Sign in")');
  await page.waitForURL((u) => !u.pathname.includes("/login"), { timeout: 20000 });
  log("after login:", page.url());

  // ---- 09 the new Export guide page ----------------------------------------
  await page.goto(`${BASE}/admin/room-export-integration`, { waitUntil: "domcontentloaded" });
  await page.waitForSelector("text=FR-REXT · MACHINE-TIER EXPORT", { timeout: 15000 });
  await page.waitForTimeout(900);
  await page.screenshot({ path: `${OUT}/09-export-guide-page.png` });
  await page.screenshot({ path: `${OUT}/09b-export-guide-full.png`, fullPage: true });
  log("09/09b captured");

  // ---- 10 sibling link on the Public Chat guide page ------------------------
  await page.goto(`${BASE}/admin/public-chat-integration`, { waitUntil: "domcontentloaded" });
  await page.waitForSelector("text=Sibling integration", { timeout: 15000 });
  await page.waitForTimeout(600);
  await page.screenshot({ path: `${OUT}/10-public-chat-sibling-link.png` });
  log("10 captured");

  log("done");
} catch (e) {
  log("FAILED:", e.message.slice(0, 300));
  const diag = await page.evaluate(() => JSON.stringify({
    url: location.href, title: document.title,
    h: [...document.querySelectorAll("h2")].map((x) => x.textContent.trim().slice(0, 40)).slice(0, 6),
  })).catch((x) => "diag-err " + x.message);
  log("DIAG:", diag);
  await page.screenshot({ path: `${OUT}/99-failure.png` }).catch(() => {});
} finally {
  await browser.close();
}
