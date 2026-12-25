import { resolve } from 'node:path';
import { expect, test, type Page } from '@playwright/test';
import { installChatFixture, me, openChat } from './fixtures';

const shots = resolve(import.meta.dirname, '../../../../docs/test-reports/2026-12-26-app-badge');

/** Record Badging API calls: headless Chromium has no Dock icon to inspect. */
async function spyBadge(page: Page) {
  await page.addInitScript(() => {
    const calls: Array<number | 'clear'> = [];
    Object.assign(window, { badgeCalls: calls });
    Object.defineProperty(navigator, 'setAppBadge', { configurable: true, value: async (n: number) => { calls.push(n); } });
    Object.defineProperty(navigator, 'clearAppBadge', { configurable: true, value: async () => { calls.push('clear'); } });
  });
}
const lastBadge = (page: Page) => page.evaluate(() => (window as unknown as { badgeCalls: unknown[] }).badgeCalls.at(-1));

/** A mutable server-side total, so a realtime event has something new to fetch. */
async function unreadWorkspaces(page: Page, initial: number) {
  const server = { total: initial };
  await page.route('**/api/v1/me/workspaces', route => route.fulfill({ json: { data: [{ workspace: { id: 'ui-workspace', slug: 'ui-studio', name: 'Banana Studio', status: 'active' }, role: 'member', unread_rooms_count: server.total ? 1 : 0, total_unread: server.total }] } }));
  return server;
}

test('TC-NOTI-067: the badge follows the unread total live and clears at zero', async ({ page }) => {
  await spyBadge(page);
  const chat = await installChatFixture(page);
  const server = await unreadWorkspaces(page, 7);
  await openChat(page);
  await expect.poll(() => lastBadge(page)).toBe(7);
  await expect(page).toHaveTitle('(7) Banana Studio');
  await page.screenshot({ path: `${shots}/01-unread-7.png` });

  server.total = 12;
  await chat.emit('workspace.unread_changed', {}, `private-user.${me.id}`);
  await expect.poll(() => lastBadge(page)).toBe(12);
  await expect(page).toHaveTitle('(12) Banana Studio');

  server.total = 0;
  await page.waitForTimeout(2_100); // unread refetches are throttled to one per 2s
  await chat.emit('workspace.unread_changed', {}, `private-user.${me.id}`);
  await expect.poll(() => lastBadge(page)).toBe('clear');
  await expect(page).toHaveTitle('Banana Studio');
  await page.screenshot({ path: `${shots}/02-all-read.png` });
});

test('TC-NOTI-067: privacy mode clears the badge', async ({ page }) => {
  await spyBadge(page);
  await installChatFixture(page);
  await unreadWorkspaces(page, 7);
  await openChat(page);
  await expect.poll(() => lastBadge(page)).toBe(7);
  // Another tab enables privacy mode.
  await page.evaluate(() => dispatchEvent(new StorageEvent('storage', { key: 'bc.privacy_mode', newValue: '1' })));
  await expect.poll(() => lastBadge(page)).toBe('clear');
  await expect(page).toHaveTitle('Banana Chat');
  await page.screenshot({ path: `${shots}/03-privacy-mode.png` });
});
