import { expect, test, type Page } from '@playwright/test';
import { readPng } from './clipboard';
import { pasteFiles } from './clipboard';
import { installChatFixture, openChat } from './fixtures';
import { dropFiles, dropSameFilesTwice } from './drop';

/**
 * FR-WEB-DND — the attachment tray shared by drop + picker + paste, the
 * upload queue (3 concurrent, selection order), per-card retry/cancel,
 * duplicate warnings and the send guard (TC-WEB-DND-051 lives here too).
 */

const input = (page: Page) => page.getByTestId('composer-input');
const cards = (page: Page) => page.getByTestId('composer-attachment');
const sendButton = (page: Page) => page.getByTestId('send-button');

async function openComposer(page: Page) {
  const chat = await installChatFixture(page, { uploads: true });
  await openChat(page);
  await input(page).click();
  return chat;
}

/** Hold every storage PUT until the test ends: uploads stay mid-flight. */
async function holdStorageUploads(page: Page) {
  await page.route('**/__ui-storage/**', () => new Promise<void>(() => {}));
}

async function stageHeldUpload(page: Page) {
  await holdStorageUploads(page);
  const png = await readPng();
  await pasteFiles(page, [{ name: 'in-flight.png', type: 'image/png', bytes: png }]);
  const card = cards(page).first();
  await expect(card).toHaveAttribute('data-status', 'uploading');
  return card;
}

test('TC-WEB-DND-051 text plus an in-flight upload never sends until uploads finish', async ({ page }) => {
  const chat = await openComposer(page);
  const card = await stageHeldUpload(page);

  await input(page).fill('คำอธิบายประกอบไฟล์');
  const send = sendButton(page);
  await expect(send, 'send stays disabled while an upload is in flight').toBeDisabled();

  await input(page).press('Enter');
  await page.waitForTimeout(400);
  expect(chat.sentMessages, 'Enter mid-upload must not queue a partial message').toHaveLength(0);
  await expect(card, 'the upload keeps running; nothing auto-sends later').toHaveAttribute('data-status', 'uploading');

  await expect(page.getByTestId('attach-wait-hint')).toBeVisible();
});

test('TC-WEB-DND-020 drop, picker and paste all feed one tray', async ({ page }) => {
  const chat = await openComposer(page);
  const png = await readPng();

  await dropFiles(page, [{ name: 'dropped.png', type: 'image/png', bytes: png }]);
  await page.getByTestId('attach-add-more').click(); // opens the shared file input
  await page.getByTestId('composer-input'); // noop keep-alive for readability
  await page.setInputFiles('input[type=file]', [{ name: 'picked.png', mimeType: 'image/png', buffer: png }]);
  await pasteFiles(page, [{ name: 'pasted.png', type: 'image/png', bytes: png }]);

  await expect(cards(page)).toHaveCount(3);
  await expect(cards(page).first()).toHaveAttribute('data-status', 'ready');
  expect(chat.uploadRequests.map((request) => request.filename)).toEqual(['dropped.png', 'picked.png', 'pasted.png']);
  expect(chat.sentMessages).toHaveLength(0);
});

test('TC-WEB-DND-021 a card reaches ready and clears its progress bar', async ({ page }) => {
  await openComposer(page);
  const png = await readPng();
  await dropFiles(page, [{ name: 'done.png', type: 'image/png', bytes: png }]);

  const card = cards(page).first();
  await expect(card).toHaveAttribute('data-status', 'ready');
  await expect(card.getByTestId('attach-progress')).toHaveCount(0);
  await expect(card.getByTestId('attach-status')).toContainText('พร้อมส่ง');
});

test('TC-WEB-DND-022 a failed upload shows a friendly error and retry succeeds', async ({ page }) => {
  const chat = await openComposer(page);
  const png = await readPng();
  let failing = true;
  await page.route('**/__ui-storage/**', async (route) => {
    if (failing) return route.fulfill({ status: 500, body: 'no' });
    return route.fallback();
  });

  await dropFiles(page, [{ name: 'flaky.png', type: 'image/png', bytes: png }]);
  const card = cards(page).first();
  await expect(card).toHaveAttribute('data-status', 'error');
  await expect(card).toContainText('อัปโหลดไม่สำเร็จ');
  await expect(sendButton(page)).toBeDisabled();

  failing = false;
  await card.getByTestId('attach-retry').click();
  await expect(card).toHaveAttribute('data-status', 'ready');
  expect(chat.uploadRequests.length, 'a retry creates a fresh ticket').toBeGreaterThanOrEqual(2);
});

test('TC-WEB-DND-023 a permanent rejection hides retry', async ({ page }) => {
  await openComposer(page);
  const png = await readPng();
  await page.route('**/api/v1/uploads**', async (route) => {
    if (route.request().method() === 'POST') {
      return route.fulfill({ status: 422, json: { error: { code: 'MEDIA_TOO_LARGE', message: 'too big', request_id: null } } });
    }
    return route.fallback();
  });

  await dropFiles(page, [{ name: 'huge.png', type: 'image/png', bytes: png }]);
  const card = cards(page).first();
  await expect(card).toHaveAttribute('data-status', 'error');
  await expect(card).toContainText('ไฟล์ใหญ่เกินกำหนด');
  await expect(card.getByTestId('attach-retry')).toHaveCount(0);
  await expect(sendButton(page)).toBeDisabled();
});

test('TC-WEB-DND-024 cancel removes the card and its upload never resumes', async ({ page }) => {
  const chat = await openComposer(page);
  const png = await readPng();
  await page.route('**/__ui-storage/**', () => new Promise<void>(() => {}));

  await dropFiles(page, [{ name: 'held.png', type: 'image/png', bytes: png }]);
  const card = cards(page).first();
  await expect(card).toHaveAttribute('data-status', 'uploading');

  await card.getByTestId('attach-remove').click();
  await expect(cards(page)).toHaveCount(0);
  expect(chat.uploadRequests).toHaveLength(1);
  expect(chat.sentMessages).toHaveLength(0);
  await expect(sendButton(page)).toBeDisabled();
});

test('TC-WEB-DND-025 uploads run three at a time in selection order', async ({ page }) => {
  const chat = await openComposer(page);
  const png = await readPng();
  await page.route('**/__ui-storage/**', () => new Promise<void>(() => {}));

  await dropFiles(page, Array.from({ length: 5 }, (_, i) => ({ name: `file-${i + 1}.png`, type: 'image/png', bytes: png })));
  await expect(cards(page)).toHaveCount(5);
  // Read statuses via evaluate: the uploading cards patch progress every
  // ~120ms under the held PUT, and locator re-resolution races that churn.
  const statuses = () => page.evaluate(() => Array.from(document.querySelectorAll('[data-testid="composer-attachment"]')).map((el) => el.getAttribute('data-status')));
  await expect.poll(statuses).toEqual(['uploading', 'uploading', 'uploading', 'queued', 'queued']);
  expect(chat.uploadRequests.map((request) => request.filename)).toEqual(['file-1.png', 'file-2.png', 'file-3.png']);

  // finishing one slot starts the next queued file
  await cards(page).first().getByTestId('attach-remove').click();
  await expect.poll(statuses).toEqual(['uploading', 'uploading', 'uploading', 'queued']);
});

test('TC-WEB-DND-026 send order follows selection order, never completion order', async ({ page }) => {
  const chat = await openComposer(page);
  const png = await readPng();
  await dropFiles(page, [
    { name: 'a-first.png', type: 'image/png', bytes: png },
    { name: 'b-second.png', type: 'image/png', bytes: png },
    { name: 'c-third.png', type: 'image/png', bytes: png },
  ]);
  await expect(cards(page).first()).toHaveAttribute('data-status', 'ready');
  await input(page).fill('photos from today');
  await sendButton(page).click();

  await expect.poll(() => chat.sentMessages.length).toBe(1);
  const sent = chat.sentMessages[0] as { attachment_ids: string[] };
  expect(sent.attachment_ids).toHaveLength(3);
  // the tray order (a, b, c) maps to ticket order ui-att-1..3
  expect(sent.attachment_ids).toEqual(['ui-att-1', 'ui-att-2', 'ui-att-3']);
});

test('TC-WEB-DND-027 byte-identical re-drop warns but still stages', async ({ page }) => {
  const chat = await openComposer(page);
  const png = await readPng();
  await dropSameFilesTwice(page, [{ name: 'same.png', type: 'image/png', bytes: png }]);
  await expect(cards(page)).toHaveCount(2);
  await expect(cards(page).nth(1)).toHaveAttribute('data-duplicate', 'true');
  await expect(cards(page).nth(1)).toContainText('ไฟล์นี้ถูกแนบไว้แล้ว');
  expect(chat.uploadRequests).toHaveLength(2);
});

test('TC-WEB-DND-028 a tray that overflows scrolls inside itself, never the page', async ({ page }) => {
  const chat = await openComposer(page);
  await page.setViewportSize({ width: 390, height: 844 });
  const png = await readPng();
  await dropFiles(page, Array.from({ length: 10 }, (_, i) => ({ name: `photo-${i + 1}.png`, type: 'image/png', bytes: png })));
  await expect(cards(page)).toHaveCount(10);
  const overflow = await page.evaluate(() => ({
    page: document.documentElement.scrollWidth - document.documentElement.clientWidth,
    row: (() => {
      const row = document.querySelector('[data-testid="attach-tray-row"]') as HTMLElement | null;
      return row ? row.scrollWidth - row.clientWidth : -1;
    })(),
  }));
  expect(overflow.page, 'page must not scroll horizontally').toBeLessThanOrEqual(0);
  expect(overflow.row, 'the tray row scrolls horizontally within itself').toBeGreaterThan(0);
  await expect.poll(() => chat.uploadRequests.length, 'every dropped file gets a ticket').toBe(10);
});

test('TC-WEB-DND-029 remove-all empties the tray and cancels queued uploads', async ({ page }) => {
  const chat = await openComposer(page);
  const png = await readPng();
  await page.route('**/__ui-storage/**', () => new Promise<void>(() => {}));

  await dropFiles(page, Array.from({ length: 4 }, (_, i) => ({ name: `c-${i + 1}.png`, type: 'image/png', bytes: png })));
  await expect(cards(page)).toHaveCount(4);
  await page.getByTestId('attach-remove-all').click();
  await expect(cards(page)).toHaveCount(0);
  expect(chat.uploadRequests, 'only the three slots that started have tickets').toHaveLength(3);
  expect(chat.sentMessages).toHaveLength(0);
});

test('TC-WEB-DND-030 the tray is keyboard- and screen-reader-aware', async ({ page }) => {
  await openComposer(page);
  const png = await readPng();
  await dropFiles(page, [{ name: 'a11y.png', type: 'image/png', bytes: png }]);
  const card = cards(page).first();
  await expect(card).toHaveAttribute('data-status', 'ready');

  const attach = page.getByTestId('attach-button');
  await expect(attach).toHaveAttribute('aria-label', 'แนบไฟล์ หรือลากไฟล์มาวางในห้องแชท');
  await expect(page.getByTestId('attach-live')).toHaveCount(1);
  await expect(card.getByTestId('attach-remove')).toHaveAttribute('aria-label', 'ลบ a11y.png');

  // keyboard removal returns focus to a sane place (the tray is still operable)
  await card.getByTestId('attach-remove').focus();
  await page.keyboard.press('Enter');
  await expect(cards(page)).toHaveCount(0);
});
