import { mkdirSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import { test, expect, type Page } from '@playwright/test';
import { readPng } from './clipboard';
import { installChatFixture, openChat } from './fixtures';
import { dropFiles } from './drop';
// The optional interaction .webm is intentionally not captured: video mode needs a per-test
// context close to flush the file. Screenshots above carry the visual evidence.

/**
 * FR-WEB-DND evidence — the DoD shots into docs/test-reports/2026-12-20-drag-drop-upload/.
 * Same harness as the regression suites: the real SPA with fixture-installed uploads.
 * The config records a webm of the interaction test as the optional artifact.
 */
const OUT = fileURLToPath(new URL('../../../../docs/test-reports/2026-12-20-drag-drop-upload', import.meta.url));

const shot = (page: Page, name: string) => page.screenshot({ path: `${OUT}/${name}` });

interface ShotFile { name: string; type: string; bytes: Buffer }

const png = async () => readPng();

const THAI_LONG_PDF: ShotFile = { name: 'รายงานสรุปผลการดำเนินงานประจำไตรมาสที่สี่ปี๒๕๖๙_ฉบับสมบูรณ์.pdf', type: 'application/pdf', bytes: Buffer.from('%PDF-1.4 fake') };
const IMG: ShotFile = { name: 'รูปวันเกิดหนู.png', type: 'image/png', bytes: Buffer.alloc(0) };
const VIDEO: ShotFile = { name: 'sprint-demo.mp4', type: 'video/mp4', bytes: Buffer.alloc(0) };
const DOC: ShotFile = { name: 'budget-2026.xlsx', type: 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet', bytes: Buffer.alloc(0) };

test.beforeAll(() => {
  mkdirSync(OUT, { recursive: true });
});

async function open(page: Page) {
  const chat = await installChatFixture(page, { uploads: true });
  await openChat(page);
  return chat;
}

/** Hold every storage PUT so uploads stay mid-flight (progress shots). */
function holdUploads(page: Page) {
  void page.route('**/__ui-storage/**', () => new Promise<void>(() => {}));
}

async function drop(page: Page, files: ShotFile[]) {
  await dropFiles(page, files.map((file) => ({ name: file.name, type: file.type, bytes: file.bytes })));
}

const cards = (page: Page) => page.getByTestId('composer-attachment');

test('01 before drag', async ({ page }) => {
  await open(page);
  await expect(page.getByTestId('composer-input')).toBeVisible();
  await shot(page, '01-before-drag.png');
});

test('02 overlay single file', async ({ page }) => {
  await open(page);
  await page.evaluate(() => {
    const data = new DataTransfer();
    data.items.add(new File([new Uint8Array([137, 80, 78, 71])], 'one.png', { type: 'image/png' }));
    document.querySelector('.bc-conversation-pane')!.dispatchEvent(new DragEvent('dragenter', { bubbles: true, cancelable: true, dataTransfer: data }));
  });
  await expect(page.getByTestId('drop-overlay')).toBeVisible();
  await shot(page, '02-overlay-single.png');
});

test('03 overlay multi file with count badge', async ({ page }) => {
  await open(page);
  await page.evaluate(() => {
    const data = new DataTransfer();
    for (let i = 0; i < 4; i++) data.items.add(new File([new Uint8Array([137, 80, 78, 71])], `f${i}.png`, { type: 'image/png' }));
    document.querySelector('.bc-conversation-pane')!.dispatchEvent(new DragEvent('dragenter', { bubbles: true, cancelable: true, dataTransfer: data }));
  });
  await expect(page.getByTestId('drop-overlay')).toHaveAttribute('data-count', '4');
  await shot(page, '03-overlay-multi.png');
});

test('04 image preview via card click', async ({ page }) => {
  await open(page);
  await drop(page, [IMG]);
  const card = cards(page).first();
  await expect(card).toHaveAttribute('data-status', 'ready');
  await card.getByRole('button').first().click();
  await expect(page.locator('.bc-viewer')).toBeVisible();
  await shot(page, '04-image-preview.png');
  await page.keyboard.press('Escape');
});

test('05 mixed tray (image + video + document)', async ({ page }) => {
  await open(page);
  await drop(page, [IMG, VIDEO, DOC]);
  await expect(cards(page)).toHaveCount(3);
  await expect(cards(page).first()).toHaveAttribute('data-status', 'ready');
  await shot(page, '05-mixed-tray.png');
});

test('06 progress with queued files', async ({ page }) => {
  const chat = await open(page);
  holdUploads(page);
  const progressPng = await png();
  await drop(page, Array.from({ length: 5 }, (_, i) => ({ name: `upload-${i + 1}.png`, type: 'image/png', bytes: progressPng })));
  await expect(cards(page).nth(3)).toHaveAttribute('data-status', 'queued');
  await expect(cards(page).first().getByTestId('attach-progress')).toBeVisible();
  await shot(page, '06-progress.png');
  void chat;
});

test('07 tray all ready', async ({ page }) => {
  await open(page);
  await drop(page, [IMG, DOC]);
  await expect(cards(page).first()).toHaveAttribute('data-status', 'ready');
  await expect(cards(page).nth(1)).toHaveAttribute('data-status', 'ready');
  await shot(page, '07-ready.png');
});

test('08 error card with retry', async ({ page }) => {
  const chat = await open(page);
  let failing = true;
  await page.route('**/__ui-storage/**', async (route) => {
    if (failing) return route.fulfill({ status: 500, body: 'no' });
    return route.fallback();
  });
  await drop(page, [{ name: 'broken.png', type: 'image/png', bytes: await png() }]);
  const card = cards(page).first();
  await expect(card).toHaveAttribute('data-status', 'error');
  await expect(card.getByTestId('attach-retry')).toBeVisible();
  await shot(page, '08-error-retry.png');
  failing = false;
  void chat;
});

test('17 blocked wording hint (fix round)', async ({ page }) => {
  const chat = await open(page);
  await page.route('**/api/v1/uploads**', async (route) => {
    if (route.request().method() === 'POST') {
      return route.fulfill({ status: 422, json: { error: { code: 'MEDIA_TYPE_BLOCKED', message: 'blocked', request_id: null } } });
    }
    return route.fallback();
  });
  await drop(page, [{ name: 'rejected.png', type: 'image/png', bytes: await png() }]);
  const card = cards(page).first();
  await expect(card).toHaveAttribute('data-status', 'error');
  const input = page.getByTestId('composer-input');
  await input.fill('แต่ยังต้องพิมพ์ข้อความ');
  await input.press('Enter');
  const hint = page.getByTestId('attach-wait-hint');
  await expect(hint).toBeVisible();
  await expect(hint).toContainText('ลบออกหรือลองใหม่');
  await shot(page, '17-blocked-error-hint.png');
  void chat;
});

test('09 invalid drop summary', async ({ page }) => {
  await open(page);
  await drop(page, [
    { name: 'installer.exe', type: 'application/x-msdownload', bytes: Buffer.alloc(0) },
    { name: 'scripts', type: '', bytes: Buffer.alloc(0) },
    { name: IMG.name, type: IMG.type, bytes: await png() },
  ]);
  await expect(cards(page)).toHaveCount(1);
  const summary = page.getByTestId('attach-reject-summary');
  await expect(summary).toBeVisible();
  await expect(summary).toContainText('2 ไฟล์แนบไม่ได้');
  await shot(page, '09-invalid-summary.png');
});

test('10 reply with attachments staged', async ({ page }) => {
  await open(page);
  const bubble = page.locator('[data-seq="39"] .bc-message-bubble');
  await bubble.hover();
  await bubble.getByRole('button', { name: 'จัดการข้อความ' }).click();
  await page.getByRole('button', { name: 'Reply' }).click();
  await expect(page.locator('.bc-reply-compose')).toBeVisible();
  await drop(page, [IMG, DOC]);
  await expect(cards(page)).toHaveCount(2);
  await shot(page, '10-reply-attachments.png');
});

test('11 sent message with attachments', async ({ page }) => {
  const chat = await open(page);
  await drop(page, [IMG]);
  await expect(cards(page).first()).toHaveAttribute('data-status', 'ready');
  await page.getByTestId('composer-input').fill('รูปจากเมื่อวานครับ');
  await page.getByTestId('send-button').click();
  // the queued outbox bubble renders above the composer until the server confirms
  await expect(page.getByTestId('outbox-message').first()).toBeVisible();
  await expect.poll(() => chat.sentMessages.length).toBe(1);
  expect((chat.sentMessages[0] as { attachment_ids: string[] }).attachment_ids).toHaveLength(1);
  await shot(page, '11-sent-message.png');
});

test('12 dark overlay', async ({ page }) => {
  await open(page);
  await page.emulateMedia({ colorScheme: 'dark' });
  await page.evaluate(() => {
    const data = new DataTransfer();
    for (let i = 0; i < 3; i++) data.items.add(new File([new Uint8Array([137, 80, 78, 71])], `d${i}.png`, { type: 'image/png' }));
    document.querySelector('.bc-conversation-pane')!.dispatchEvent(new DragEvent('dragenter', { bubbles: true, cancelable: true, dataTransfer: data }));
  });
  await expect(page.getByTestId('drop-overlay')).toBeVisible();
  await shot(page, '12-dark-overlay.png');
});

test('13 dark tray', async ({ page }) => {
  await open(page);
  await page.emulateMedia({ colorScheme: 'dark' });
  holdUploads(page);
  await drop(page, [IMG, VIDEO, DOC, THAI_LONG_PDF]);
  await expect(cards(page)).toHaveCount(4);
  await shot(page, '13-dark-tray.png');
});

test('14 mobile 390px', async ({ page }) => {
  await open(page);
  await page.setViewportSize({ width: 390, height: 844 });
  holdUploads(page);
  await drop(page, [IMG, DOC]);
  await expect(cards(page)).toHaveCount(2);
  await shot(page, '14-mobile.png');
});

test('15 tablet 768px', async ({ page }) => {
  await open(page);
  await page.setViewportSize({ width: 768, height: 1024 });
  holdUploads(page);
  await drop(page, [IMG, VIDEO, DOC]);
  await expect(cards(page)).toHaveCount(3);
  await shot(page, '15-tablet.png');
});

test('16 long Thai filename truncation', async ({ page }) => {
  await open(page);
  holdUploads(page);
  await drop(page, [THAI_LONG_PDF, { name: 'short.pdf', type: 'application/pdf', bytes: Buffer.alloc(0) }]);
  await expect(cards(page)).toHaveCount(2);
  const clipped = await cards(page).first().evaluate((el) => {
    const label = el.querySelector('.truncate') as HTMLElement;
    return label.scrollWidth > label.clientWidth;
  });
  expect(clipped, 'the long Thai name clips with an ellipsis').toBe(true);
  await shot(page, '16-long-thai-filename.png');
});
