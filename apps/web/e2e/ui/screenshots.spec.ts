import { test, expect, type Page } from '@playwright/test';
import { mkdirSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import { installChatFixture, openChat } from './fixtures';

/**
 * FR-TR test-report evidence — one PNG per DoD shot, saved to
 * docs/test-reports/2026-12-20-ai-translation/. This is not an assertion
 * suite; it drives the same fixture-installed SPA the regression suite uses
 * and photographs the real components. A last-mile route replaces the mock
 * translation text with realistic copy for the pictures only.
 */
const OUT = fileURLToPath(new URL('../../../../docs/test-reports/2026-12-20-ai-translation', import.meta.url));
const TH_COPY = 'ดูดีแล้ว! เรียบง่าย ๆ ไว้เลย ✨';

const shot = (page: Page, name: string) => page.screenshot({ path: `${OUT}/${name}`, fullPage: false });

test.beforeAll(() => {
  mkdirSync(OUT, { recursive: true });
});

async function install(page: Page) {
  const fixture = await installChatFixture(page);
  // Registered LAST so it wins over the base fixture's translate mock.
  await page.route(/\/api\/v1\/rooms\/[^/]+\/messages\/[^/]+\/translate$/, async (route) => {
    const { target_language: language } = route.request().postDataJSON() as { target_language: string };
    return route.fulfill({ json: { data: {
      message_id: 'ui-message-40',
      target_language: language,
      translated_text: language === 'th' ? TH_COPY : `Looks good! Keeping it simple ✨ (${language})`,
      source_version: 0,
    } } });
  });
  return fixture;
}

// seq 40 is the viewer's own English message — translating it to Thai shows
// the mine-tinted bubble, the in-bubble section, and a believable pair.
async function translateOwn(page: Page) {
  const bubble = page.locator('[data-seq="40"] .bc-message-bubble');
  await bubble.hover();
  await bubble.getByRole('button', { name: 'จัดการข้อความ' }).click();
  await page.getByTestId('translate-button').click();
  await expect(bubble.getByTestId('translation-text')).toBeVisible();
  return bubble;
}

test('01 context menu with the Translate item', async ({ page }) => {
  await install(page);
  await openChat(page);
  const bubble = page.locator('[data-seq="40"] .bc-message-bubble');
  await bubble.hover();
  await bubble.getByRole('button', { name: 'จัดการข้อความ' }).click();
  await expect(page.getByTestId('translate-button')).toBeVisible();
  await shot(page, '01-context-menu-translate.png');
});

test('02 translated bubble (Thai)', async ({ page }) => {
  await install(page);
  await openChat(page);
  const bubble = await translateOwn(page);
  await expect(bubble.getByTestId('translation-text')).toContainText(TH_COPY);
  await page.waitForTimeout(260);
  await shot(page, '02-translated-bubble-th.png');
});

test('03 language picker (desktop popover)', async ({ page }) => {
  await install(page);
  await openChat(page);
  const bubble = await translateOwn(page);
  await bubble.getByTestId('translation-language-pill').click();
  await expect(page.getByTestId('translation-picker')).toBeVisible();
  await expect(page.getByTestId('translation-lang-th')).toBeVisible();
  await shot(page, '03-language-picker.png');
});

test('04 loading skeleton', async ({ page }) => {
  const fixture = await installChatFixture(page);
  await openChat(page);
  fixture.holdTranslate();
  const bubble = page.locator('[data-seq="40"] .bc-message-bubble');
  await bubble.hover();
  await bubble.getByRole('button', { name: 'จัดการข้อความ' }).click();
  await page.getByTestId('translate-button').click();
  await expect(bubble.getByTestId('translation-loading')).toBeVisible();
  await shot(page, '04-loading-skeleton.png');
  fixture.releaseTranslate();
});

test('05 inline error with retry', async ({ page }) => {
  const fixture = await installChatFixture(page);
  await openChat(page);
  fixture.failTranslate({ status: 503, code: 'AI_PROVIDER_ERROR' });
  const bubble = page.locator('[data-seq="40"] .bc-message-bubble');
  await bubble.hover();
  await bubble.getByRole('button', { name: 'จัดการข้อความ' }).click();
  await page.getByTestId('translate-button').click();
  await expect(bubble.getByTestId('translation-error')).toBeVisible();
  await shot(page, '05-error-retry.png');
});

test('06 mobile viewport (bottom-sheet picker)', async ({ page }) => {
  await install(page);
  await page.setViewportSize({ width: 390, height: 844 });
  await openChat(page);
  const bubble = await translateOwn(page);
  await bubble.getByTestId('translation-language-pill').click();
  await expect(page.getByTestId('translation-picker')).toBeVisible();
  await shot(page, '06-mobile-picker-sheet.png');
});

test('07 light mode', async ({ page }) => {
  await install(page);
  await page.emulateMedia({ colorScheme: 'light' });
  await openChat(page);
  const bubble = await translateOwn(page);
  await bubble.getByTestId('translation-language-pill').click();
  await expect(page.getByTestId('translation-picker')).toBeVisible();
  await shot(page, '07-light-mode.png');
});

test('08 dark mode', async ({ page }) => {
  await install(page);
  await page.emulateMedia({ colorScheme: 'dark' });
  await openChat(page);
  const bubble = await translateOwn(page);
  await expect(bubble.getByTestId('translation-text')).toContainText(TH_COPY);
  await bubble.getByTestId('translation-language-pill').click();
  await expect(page.getByTestId('translation-picker')).toBeVisible();
  await page.waitForTimeout(260);
  await shot(page, '08-dark-mode.png');
});
