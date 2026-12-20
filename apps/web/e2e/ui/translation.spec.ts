import { test, expect, chromium, type Page } from '@playwright/test';
import { existsSync } from 'node:fs';
import { mkdtemp } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { installChatFixture, openChat, message } from './fixtures';

const TARGET = '[data-seq="39"]';
const bubble = (page: Page) => page.locator(`${TARGET} .bc-message-bubble`);
const original39 = message(39).body;

async function openMenu(page: Page) {
  await bubble(page).hover();
  await bubble(page).getByRole('button', { name: 'จัดการข้อความ' }).click();
}

async function translate(page: Page) {
  await openMenu(page);
  await page.getByTestId('translate-button').click();
}

const translationKeys = (page: Page) => page.evaluate(() => Object.keys(localStorage).filter((key) => key.startsWith('banana:translation:v1')));

test('TC-TR-001/002 menu opens the in-bubble section and the original stays intact', async ({ page }) => {
  const fixture = await installChatFixture(page);
  await openChat(page);
  await translate(page);

  const section = bubble(page).getByTestId('translation-section');
  await expect(section).toBeVisible();
  await expect(section).toContainText('แปลเป็น');
  await expect(bubble(page).getByTestId('translation-text')).toContainText('[th]');
  await expect(bubble(page)).toContainText(original39!); // original on top, translation below
  expect(fixture.translateRequests).toEqual([{ messageId: 'ui-message-39', language: 'th' }]);
});

test('TC-TR-003 Thai and English are pinned first with a check on the current language', async ({ page }) => {
  await installChatFixture(page);
  await openChat(page);
  await translate(page);
  await page.getByTestId('translation-language-pill').click();

  const options = page.getByTestId('translation-picker').getByRole('option');
  await expect(options.nth(0)).toHaveAttribute('data-testid', 'translation-lang-th');
  await expect(options.nth(1)).toHaveAttribute('data-testid', 'translation-lang-en');
  await expect(options.nth(0)).toHaveAttribute('aria-selected', 'true');
  await expect(options.nth(3)).toHaveAttribute('aria-selected', 'false');
});

test('TC-TR-004 search filters and switching language re-translates immediately', async ({ page }) => {
  const fixture = await installChatFixture(page);
  await openChat(page);
  await translate(page);
  await page.getByTestId('translation-language-pill').click();

  const search = page.getByTestId('translation-picker').getByLabel('ค้นหาภาษา…');
  await search.fill('ja');
  const options = page.getByTestId('translation-picker').getByRole('option');
  await expect(options).toHaveCount(1);
  await page.getByTestId('translation-lang-ja').click();

  await expect(bubble(page).getByTestId('translation-text')).toContainText('[ja]');
  await expect(page.getByTestId('translation-language-pill')).toContainText('日本語');
  expect(fixture.translateRequests.map((entry) => entry.language)).toEqual(['th', 'ja']);
});

test('TC-TR-008 repeat uses the cache — no new API call, back-switch renders instantly', async ({ page }) => {
  const fixture = await installChatFixture(page);
  await openChat(page);
  await translate(page);
  await expect(bubble(page).getByTestId('translation-text')).toBeVisible();
  expect(fixture.translateRequests).toHaveLength(1);

  await page.getByTestId('translation-close').click(); // × hides, cache stays
  await expect(bubble(page).getByTestId('translation-section')).toHaveCount(0);
  await translate(page); // reopen from the menu
  await expect(bubble(page).getByTestId('translation-text')).toContainText('[th]');
  expect(fixture.translateRequests).toHaveLength(1); // cache hit, no second call

  await page.getByTestId('translation-language-pill').click();
  await page.getByTestId('translation-lang-en').click();
  await expect(bubble(page).getByTestId('translation-text')).toContainText('[en]');
  await page.getByTestId('translation-language-pill').click();
  await page.getByTestId('translation-lang-th').click(); // cached language
  await expect(bubble(page).getByTestId('translation-text')).toContainText('[th]');
  expect(fixture.translateRequests.map((entry) => entry.language)).toEqual(['th', 'en']);
});

test('TC-TR-009 reload restores the expanded translation without an API call', async ({ page }) => {
  const fixture = await installChatFixture(page);
  await openChat(page);
  await translate(page);
  await expect(bubble(page).getByTestId('translation-text')).toContainText('[th]');

  await page.reload();
  await openChat(page);
  await expect(bubble(page).getByTestId('translation-text')).toContainText('[th]');
  expect(fixture.translateRequests).toHaveLength(1);
});

test('TC-TR-010 room switch and return keeps the translation', async ({ page }) => {
  const fixture = await installChatFixture(page);
  await openChat(page);
  await translate(page);
  await expect(bubble(page).getByTestId('translation-text')).toContainText('[th]');

  await page.goto('/rooms/ui-direct');
  await expect(page.locator('[data-testid="message-list"]')).toBeVisible();
  await page.goto('/rooms/ui-design');
  await expect(bubble(page).getByTestId('translation-text')).toContainText('[th]');
  expect(fixture.translateRequests).toHaveLength(1);
});

test('TC-TR-012 logout clears every translation key', async ({ page }) => {
  await installChatFixture(page);
  await openChat(page);
  await translate(page);
  await expect(bubble(page).getByTestId('translation-text')).toBeVisible();
  expect(await translationKeys(page).then((keys) => keys.length)).toBeGreaterThan(0);

  await page.getByRole('button', { name: 'Sign out' }).click();
  await expect.poll(async () => (await translationKeys(page)).length, { timeout: 5_000 }).toBe(0);
});

test('TC-TR-014 an edit invalidates the cache — the next open re-translates', async ({ page }) => {
  const fixture = await installChatFixture(page);
  await openChat(page);
  await translate(page);
  await expect(bubble(page).getByTestId('translation-text')).toContainText('[th]');
  expect(fixture.translateRequests).toHaveLength(1);

  await fixture.emit('message.updated', { message: { ...message(39), body: 'ข้อความแก้ไขแล้ว', edit_count: 1, edited_at: new Date().toISOString() } });
  await expect(bubble(page)).toContainText('ข้อความแก้ไขแล้ว');

  await page.getByTestId('translation-close').click();
  await translate(page); // source_version mismatch → cache dropped → fresh call
  await expect(bubble(page).getByTestId('translation-text')).toBeVisible();
  expect(fixture.translateRequests).toHaveLength(2);
});

test('TC-TR-015 deleting the message drops its cache', async ({ page }) => {
  const fixture = await installChatFixture(page);
  await openChat(page);
  await translate(page);
  await expect(bubble(page).getByTestId('translation-text')).toBeVisible();
  expect((await translationKeys(page)).some((key) => key.includes(':ui-message-39'))).toBe(true);

  await fixture.emit('message.deleted', { message_id: 'ui-message-39', delete_reason: 'sender' });
  await expect(page.locator(`${TARGET} [data-testid="deleted-placeholder"]`)).toBeVisible();
  await expect.poll(async () => (await translationKeys(page)).filter((key) => key.includes(':ui-message-39')).length).toBe(0);
});

test('TC-TR-016 copy puts only the translation on the clipboard', async ({ page }) => {
  await installChatFixture(page);
  await page.context().grantPermissions(['clipboard-read', 'clipboard-write'], { origin: 'http://127.0.0.1:5180' });
  await openChat(page);
  await translate(page);
  await expect(bubble(page).getByTestId('translation-text')).toBeVisible();

  await page.getByTestId('translation-copy').click();
  await expect(page.getByText('คัดลอกแล้ว')).toBeVisible();
  // exact equality: the clipboard holds the translation and nothing else
  const clipboard = await page.evaluate(() => navigator.clipboard.readText());
  expect(clipboard).toBe(`[th] ${message(39).body}`);
});

test('TC-TR-017 provider failure shows the inline error and retry recovers', async ({ page }) => {
  const fixture = await installChatFixture(page);
  await openChat(page);
  fixture.failTranslate({ status: 503, code: 'AI_PROVIDER_ERROR' });
  await translate(page);

  const error = bubble(page).getByTestId('translation-error');
  await expect(error).toContainText('แปลไม่สำเร็จ');
  await error.getByTestId('translation-retry').click();
  await expect(bubble(page).getByTestId('translation-text')).toContainText('[th]');
});

test('TC-TR-018 rapid language switches settle on the last choice', async ({ page }) => {
  const fixture = await installChatFixture(page);
  await openChat(page);
  fixture.holdTranslate();
  await translate(page); // th request is held server-side
  await expect(bubble(page).getByTestId('translation-loading')).toBeVisible();
  await page.getByTestId('translation-language-pill').click();
  await page.getByTestId('translation-lang-en').click(); // en request joins the hold
  await fixture.releaseTranslate();

  await expect(bubble(page).getByTestId('translation-text')).toContainText('[en]');
  await expect(bubble(page).getByTestId('translation-text')).not.toContainText('[th]');
  await expect(page.getByTestId('translation-language-pill')).toContainText('English');
});

test('TC-TR-022 expanding a mid-list bubble does not jump the scroll position', async ({ page }) => {
  await installChatFixture(page);
  await openChat(page);
  const list = page.getByTestId('message-list');
  // A mid-history row, away from the sticky-bottom zone the list intentionally locks
  const target = page.locator('[data-seq="21"] .bc-message-bubble');
  await list.evaluate((el) => { const row = el.querySelector('[data-seq="21"]'); if (row) el.scrollTop = (row as HTMLElement).offsetTop - el.clientHeight / 2; });
  const before = await list.evaluate((el) => el.scrollTop);

  await target.hover();
  await target.getByRole('button', { name: 'จัดการข้อความ' }).click();
  await page.getByTestId('translate-button').click();
  await expect(target.getByTestId('translation-text')).toBeVisible();
  await page.waitForTimeout(260); // let the 200ms expansion animation settle

  const after = await list.evaluate((el) => el.scrollTop);
  expect(Math.abs(after - before)).toBeLessThanOrEqual(2);
});

test('TC-TR-020 mobile viewport opens the picker as a bottom sheet', async ({ page }) => {
  await installChatFixture(page);
  await page.setViewportSize({ width: 390, height: 844 });
  await openChat(page);
  await translate(page);
  await page.getByTestId('translation-language-pill').click();

  const picker = page.getByTestId('translation-picker');
  await expect(picker).toBeVisible();
  const box = await picker.boundingBox();
  const viewport = page.viewportSize();
  expect(box).not.toBeNull();
  expect(viewport).not.toBeNull();
  expect(box!.y + box!.height).toBeGreaterThanOrEqual(viewport!.height - 2); // pinned to the bottom edge
  await expect(picker.getByTestId('translation-lang-th')).toBeVisible();
});

test('TC-TR-021 the picker follows the color scheme', async ({ page }) => {
  await installChatFixture(page);
  await page.emulateMedia({ colorScheme: 'dark' });
  await openChat(page);
  await translate(page);
  await page.getByTestId('translation-language-pill').click();

  const background = await page.getByTestId('translation-picker').evaluate((el) => getComputedStyle(el).backgroundColor);
  expect(background).toBe('rgb(32, 42, 51)'); // the dark picker surface
  await expect(page.getByTestId('translation-picker')).toBeVisible();
});

test('TC-TR-023 logging out mid-request leaves no cache behind', async ({ page }) => {
  const fixture = await installChatFixture(page);
  await openChat(page);
  fixture.holdTranslate();
  await translate(page);
  await expect(bubble(page).getByTestId('translation-loading')).toBeVisible();

  await page.getByRole('button', { name: 'Sign out' }).click();
  await expect.poll(async () => (await translationKeys(page)).length, { timeout: 5_000 }).toBe(0);

  fixture.releaseTranslate(); // the late response must not write anything
  await page.waitForTimeout(400);
  expect(await translationKeys(page)).toEqual([]);
});

test('TC-TR-011 a full browser restart keeps the cached translation', async () => {
  const executablePath = process.env.PLAYWRIGHT_CHROMIUM_EXECUTABLE_PATH
    ?? (existsSync('/home/frankent/.cache/ms-playwright/chromium-1223/chrome-linux64/chrome') ? '/home/frankent/.cache/ms-playwright/chromium-1223/chrome-linux64/chrome' : undefined);
  const userDataDir = await mkdtemp(join(tmpdir(), 'banana-tr011-'));
  const context = await chromium.launchPersistentContext(userDataDir, { executablePath, viewport: { width: 1440, height: 900 } });
  const page = context.pages()[0] ?? await context.newPage();
  const fixture = await installChatFixture(page);
  await page.goto('/rooms/ui-design');
  await expect(page.locator(`${TARGET} [data-testid="message"]`)).toBeVisible();
  await translate(page);
  await expect(bubble(page).getByTestId('translation-text')).toContainText('[th]');
  expect(fixture.translateRequests).toHaveLength(1);

  await context.close(); // "restart"
  const reopened = await chromium.launchPersistentContext(userDataDir, { executablePath, viewport: { width: 1440, height: 900 } });
  const page2 = reopened.pages()[0] ?? await reopened.newPage();
  const fixture2 = await installChatFixture(page2);
  await page2.goto('/rooms/ui-design');
  await expect(bubble(page2).getByTestId('translation-text')).toContainText('[th]');
  expect(fixture2.translateRequests).toHaveLength(0); // restored from disk, no new call

  await reopened.close();
});
