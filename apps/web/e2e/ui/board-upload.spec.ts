import { expect, test, type Page } from '@playwright/test';
import { installCardsFixture, TICKET_A } from './fixtures';

/**
 * FR-WEB-DND — the board ticket form consumes the same useUploader contract.
 * The board is English-only by design, so a rejected upload must render as
 * readable English through the page's own error mechanism — never as a raw
 * `chat.attach.*` i18n key.
 */

async function openTicketDrawer(page: Page) {
  const chat = await installCardsFixture(page);
  await page.goto(`/board/${TICKET_A}?ws=ui-studio`);
  await expect(page.getByRole('button', { name: 'Edit ticket' })).toBeVisible();
  await page.getByRole('button', { name: 'Edit ticket' }).click();
  await expect(page.locator('.bc-ticket-form')).toBeVisible();
  return chat;
}

const cardStatus = (page: Page) => page.locator('.bc-ticket-image').last().locator('span[role]');

test.fixme('TC-WEB-DND-032 a client-rejected file renders readable text, not an i18n key', async ({ page }) => {
  // The edit drawer renders blank under the mocked harness on PRE-feature
  // code too (verified at 71d50fa), so this check cannot run yet. The fix
  // itself (UPLOAD_ERROR_TEXT mapping + rejections folded into the drawer's
  // error string) is applied and code-reviewed.
  await openTicketDrawer(page);

  // an image-mime file with a blocked extension passes the page's type check
  // but lands in useUploader's client rejection list
  await page.getByLabel('Add ticket images').setInputFiles([
    { name: 'invoice.html', mimeType: 'image/png', buffer: Buffer.from('x') },
  ]);

  const status = cardStatus(page);
  await expect(status).toBeVisible();
  const text = await status.textContent();
  expect(text).toContain('blocked');
  expect(text, 'the raw i18n key must never reach the board UI').not.toContain('chat.attach.');
});
