import { mkdirSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import { test, type Page } from '@playwright/test';
import { installCardsFixture, installMeetingsFixture, MEET_NEVER, openChat, T_ORIGIN } from './fixtures';

/**
 * FR-MEET-001 / DEC-112 evidence — the visual states of permanent meeting
 * links into docs/test-reports/2026-12-21-meeting-no-expiry/. Same harness as
 * the regression suite: the real SPA with the meetings fixture installed.
 */
const OUT = fileURLToPath(new URL('../../../../docs/test-reports/2026-12-21-meeting-no-expiry', import.meta.url));

const shot = (page: Page, name: string) => page.screenshot({ path: `${OUT}/${name}` });

test.beforeAll(() => {
  mkdirSync(OUT, { recursive: true });
});

test('evidence: creation form with the Never expires option', async ({ page }) => {
  await installMeetingsFixture(page);
  await page.goto('/meetings');
  await page.locator('.bc-meeting-create select').selectOption('null');
  await page.locator('.bc-meeting-create input').fill('Company meeting room');
  await shot(page, '01-create-form-never-option.png');
});

test('evidence: the meeting list with permanent, expired and ended states', async ({ page }) => {
  await installMeetingsFixture(page);
  await page.goto('/meetings');
  await page.locator('.bc-meeting-list article').first().waitFor();
  await shot(page, '02-meeting-list-states.png');
});

test('evidence: the expired card keeps only the revive control', async ({ page }) => {
  await installMeetingsFixture(page);
  await page.goto('/meetings');
  const expired = page.locator('.bc-meeting-list article').filter({ hasText: 'Old review' });
  await expired.waitFor();
  await expired.screenshot({ path: `${OUT}/03-expired-card-revive.png` });
});

test('evidence: a failing expiry update surfaces the error and resets the select', async ({ page }) => {
  const server = await installMeetingsFixture(page);
  await page.goto('/meetings');
  server.expiryFailure = { status: 409 };
  await page.getByLabel('Change expiration for Sprint planning').selectOption('24');
  await page.getByRole('alert').waitFor();
  await shot(page, '04-expiry-update-failure.png');
});

test('evidence: the chat meeting card shows the no-expiration label', async ({ page }) => {
  await page.setViewportSize({ width: 390, height: 844 });
  await installCardsFixture(page, { messages: { 40: { body: `${T_ORIGIN}/meet/${MEET_NEVER}` } } });
  await page.route(/\/api\/v1\/public-meetings\/[0-9a-f]{64}$/, route => {
    const code = new URL(route.request().url()).pathname.match(/public-meetings\/([0-9a-f]{64})/)![1]!;
    if (code !== MEET_NEVER) return route.fallback();
    return route.fulfill({ json: { data: { title: 'Standing room', expires_at: null, capacity: 8, identity: null } } });
  });
  await openChat(page);
  const mc = page.locator('[data-seq="40"]').getByTestId('meeting-link-card');
  await mc.waitFor();
  await mc.screenshot({ path: `${OUT}/05-meeting-card-never.png` });
});

test('evidence: the meetings page on a phone viewport', async ({ page }) => {
  await page.setViewportSize({ width: 390, height: 844 });
  await installMeetingsFixture(page);
  await page.goto('/meetings');
  await page.locator('.bc-meeting-list article').first().waitFor();
  await shot(page, '06-meetings-mobile.png');
});