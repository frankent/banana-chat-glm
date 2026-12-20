import { readPng } from './clipboard';
import { expect, test, type Page } from '@playwright/test';
import { installChatFixture, openChat } from './fixtures';
import { pasteFiles } from './clipboard';

/**
 * FR-WEB-DND — attachment tray + drag & drop. The first test pins the send
 * guard: a message with text must never send while an attachment is still
 * in flight, because send-time filtering silently drops that attachment
 * (partial attachment loss). Everything here runs against the existing
 * uploads fixture; a spec-level route holds the storage PUT so a staged file
 * really stays mid-upload.
 */

const input = (page: Page) => page.getByTestId('composer-input');
const cards = (page: Page) => page.getByTestId('composer-attachment');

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
  const send = page.getByTestId('send-button');
  await expect(send, 'send stays disabled while an upload is in flight').toBeDisabled();

  await input(page).press('Enter');
  await page.waitForTimeout(400);
  expect(chat.sentMessages, 'Enter mid-upload must not queue a partial message').toHaveLength(0);
  await expect(card, 'the upload keeps running; nothing auto-sends later').toHaveAttribute('data-status', 'uploading');

  await expect(page.getByTestId('attach-wait-hint')).toBeVisible();
});
