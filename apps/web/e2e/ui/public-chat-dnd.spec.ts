import { readPng } from './clipboard';
import { expect, test, type Page } from '@playwright/test';
import { installChatFixture } from './fixtures';

/**
 * FR-WEB-DND on the public-chat agent surface (PublicChatRoomPage). The staff
 * composer consumes the same useUploader contract; these tests pin that the
 * shared sendable flag blocks send until EVERY staged file settles, and that
 * client-side rejections are visible here too — neither was true when the
 * hook gained the queued status.
 */

const ROOM_ID = '01hx5k8m3p9q2r7s4t6v1w0pcr';

const staffRoom = {
  id: ROOM_ID, customer_name: 'Friday planning', provider_name: 'Banana Studio', status: 'in_progress', status_public: 'open',
  kind: 'group', has_meeting: false, created_by: 'ui-me', locale: 'en', last_seq: 0, needs_reply: false,
  created_at: '2026-11-02T09:00:00Z', expires_at: '2026-12-02T09:00:00Z', last_message_at: null, assigned_to: null, claimed_at: null, first_response_at: null,
  external_ref: null, last_visitor_seq: 0, last_agent_seq: 0, my_last_read_seq: 0, unread_count: 0, closed_at: null, meta: null,
};

const chips = (page: Page) => page.locator('.bc-pchat-staged span');
const chipStatus = (page: Page, index: number) => chips(page).nth(index).locator('small');

async function staffComposer(page: Page, opts: { failUploadCreates?: boolean } = {}) {
  const chat = await installChatFixture(page, { uploads: true });
  const sent: Array<Record<string, unknown>> = [];
  let tickets = 0;
  // The complete answers `processing` and the poll keeps saying so until the
  // test flips this flag — a deterministic way to hold three cards in a
  // settled-for-the-old-guard state (processing was never counted as busy)
  // while the fourth sits queued.
  let pollReady = false;

  await page.route(`**/api/v1/public-chat/rooms/${ROOM_ID}/uploads`, async (route) => {
    if (opts.failUploadCreates === true) {
      return route.fulfill({ status: 422, json: { error: { code: 'MEDIA_TYPE_BLOCKED', message: 'blocked', request_id: null } } });
    }
    tickets += 1;
    return route.fulfill({ json: { data: { attachment: { id: `pc-att-${tickets}`, status: 'processing' }, upload_url: `http://127.0.0.1:5180/__pchat-storage/pc-att-${tickets}`, multipart: null } } });
  });
  await page.route('**/__pchat-storage/**', (route) => route.fulfill({ status: 200 }));
  await page.route(/\/api\/v1\/uploads\/pc-att-\d+\/complete$/, async (route) => {
    const id = new URL(route.request().url()).pathname.split('/')[4] ?? '';
    return route.fulfill({ json: { data: { attachment: { id, status: pollReady ? 'ready' : 'processing' } } } });
  });
  await page.route('**/api/v1/attachments/**', async (route) => {
    const id = new URL(route.request().url()).pathname.split('/').pop() ?? '';
    return route.fulfill({ json: { data: { attachment: { id, status: pollReady ? 'ready' : 'processing' } } } });
  });
  await page.route(`**/api/v1/public-chat/rooms/${ROOM_ID}/messages**`, async (route) => {
    const request = route.request();
    if (request.method() === 'GET') return route.fulfill({ json: { data: { messages: [], last_seq: 0 } } });
    const payload = request.postDataJSON() as { body?: string };
    sent.push(payload);
    return route.fulfill({ json: { data: { message: {
      id: `m-${sent.length}`, seq: sent.length, sender_kind: 'agent', display_name: 'Alex Morgan', guest_id: null,
      type: payload.body ? 'text' : 'file', body: payload.body ?? null, system_event: null, system_meta: null,
      reply_to: null, attachments: [], deleted: false, created_at: new Date().toISOString(),
    } } } });
  });
  await page.route(`**/api/v1/public-chat/rooms/${ROOM_ID}?*`, (route) => route.fulfill({ json: { data: { room: staffRoom } } }));
  await page.route(`**/api/v1/public-chat/rooms/${ROOM_ID}`, (route) => route.fulfill({ json: { data: { room: staffRoom } } }));

  await page.goto(`/public-chat/${ROOM_ID}`);
  await expect(page.locator('.bc-pchat-composer')).toBeVisible();

  const attach = page.locator('.bc-pchat-attach input');
  return { chat, sent, attach, settlePolls: () => { pollReady = true; } };
}

const png = async () => readPng();

test('TC-WEB-DND-045 public chat: queued files block send and every staged file ships', async ({ page }) => {
  const { sent, attach, settlePolls } = await staffComposer(page);
  const bytes = await png();

  await attach.setInputFiles(Array.from({ length: 4 }, (_, i) => ({
    name: `claim-${i + 1}.png`, mimeType: 'image/png', buffer: bytes,
  })));

  await expect(chips(page)).toHaveCount(4);
  // three files settle into processing (slot-holding), the fourth stays queued
  await expect.poll(async () => Promise.all([0, 1, 2, 3].map((i) => chipStatus(page, i).textContent())))
    .toEqual(['Processing…', 'Processing…', 'Processing…', 'Queued']);
  const send = page.locator('.bc-pchat-send');
  await expect(send, 'send stays disabled while a file is queued').toBeDisabled();
  await page.getByLabel('Write a reply...').fill('screenshots attached');
  await expect(send, 'caption alone does not re-enable send').toBeDisabled();
  expect(sent, 'clicking send mid-queue must not drop the queued file').toHaveLength(0);

  settlePolls();
  await expect(chipStatus(page, 0)).toHaveText('Ready to send', { timeout: 15_000 });
  await expect.poll(async () => Promise.all([0, 1, 2, 3].map((i) => chipStatus(page, i).textContent())))
    .toEqual(['Ready to send', 'Ready to send', 'Ready to send', 'Ready to send']);
  await expect(send).toBeEnabled();
  await send.click();

  await expect.poll(() => sent.length).toBe(1);
  const attachmentIds = (sent[0] as { attachment_ids?: string[] }).attachment_ids ?? [];
  expect(attachmentIds, 'all four files ship — none silently dropped').toHaveLength(4);
});

test('TC-WEB-DND-046 public chat: blocked files surface a visible rejection', async ({ page }) => {
  const { sent, attach } = await staffComposer(page);
  const bytes = await png();

  await attach.setInputFiles([
    { name: 'invoice.html', mimeType: 'image/png', buffer: bytes },
    { name: 'kept.png', mimeType: 'image/png', buffer: bytes },
  ]);

  const summary = page.getByTestId('pchat-reject-summary');
  await expect(summary).toBeVisible();
  await expect(summary).toContainText('invoice.html');
  await expect(summary).toContainText('this file type is blocked');
  await expect(chips(page)).toHaveCount(1);
  expect((sent.length), 'nothing sends while the rejection is unresolved').toBe(0);
});

test('TC-WEB-DND-047 staff composer: a failed file shows readable error text, not raw "error"', async ({ page }) => {
  const { attach } = await staffComposer(page, { failUploadCreates: true });
  const bytes = await png();

  await attach.setInputFiles([{ name: 'rejected.png', mimeType: 'image/png', buffer: bytes }]);
  const chip = page.locator('.bc-pchat-staged span').first();
  await expect(chip).toHaveCount(1);
  const text = await chip.textContent();
  expect(text).toContain('this file type is blocked');
  expect(text).toContain('remove it with');
  expect(text, 'the raw status word must not be the only signal').not.toMatch(/^error$/);

  await expect(page.locator('.bc-pchat-send')).toBeDisabled();
});

const VISITOR_CODE = 'b'.repeat(64);

test('TC-WEB-DND-048 visitor composer: a failed file shows readable error text, not raw "error"', async ({ page }) => {
  const chat = await installChatFixture(page, { uploads: true });
  await page.route(`**/api/v1/public-chat/${VISITOR_CODE}**`, async (route) => {
    const path = new URL(route.request().url()).pathname.replace(`/api/v1/public-chat/${VISITOR_CODE}`, '');
    if (path === '' || path === '/') {
      return route.fulfill({ json: { data: { room: { id: VISITOR_CODE, customer_name: 'Friday planning', provider_name: 'Banana Studio', status_public: 'open', locale: 'en', created_at: null, expires_at: '2099-01-01T00:00:00Z', last_seq: 1 }, viewer: { kind: 'guest', display_name: 'Mali', guest_id: 'g-mali' }, feature_enabled: true, can_send: true, closed_reason: null, requires_password: false, has_meeting: false } } });
    }
    if (path === '/messages') return route.fulfill({ json: { data: { last_seq: 1, messages: [] } } });
    if (path === '/uploads' && route.request().method() === 'POST') {
      return route.fulfill({ status: 422, json: { error: { code: 'MEDIA_TYPE_BLOCKED', message: 'blocked', request_id: null } } });
    }
    return route.fulfill({ json: { data: {} } });
  });
  await page.addInitScript((c) => localStorage.setItem(`bc.pchat.guest.${c}`, `pcg_${'a'.repeat(64)}`), VISITOR_CODE);
  await page.goto(`/support/${VISITOR_CODE}`);
  await expect(page.locator('.pc-composer')).toBeVisible();

  await page.locator('.pc-attach input').setInputFiles([{ name: 'rejected.png', mimeType: 'image/png', buffer: await png() }]);
  const chip = page.locator('.pc-staged span').first();
  await expect(chip).toHaveCount(1);
  const text = await chip.textContent();
  expect(text).toContain('this file type is blocked');
  expect(text).toContain('remove it with');
  expect(text, 'the raw status word must not be the only signal').not.toMatch(/^error$/);

  await expect(page.locator('.pc-composer-box button').last()).toBeDisabled();
});
