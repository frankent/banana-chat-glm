import { readPng } from './clipboard';
import { expect, test, type Page } from '@playwright/test';
import { installChatFixture, openChat } from './fixtures';

/**
 * FR-WEB-DND — the drag engine and the drop-zone overlay. Files drags are
 * synthesized with DataTransfer payloads (a browser cannot synthesize a real
 * OS drag), so `webkitGetAsEntry` is null on every item here and folder
 * detection runs on the fallback heuristic. Real OS-level drags are recorded
 * NOT TESTED in the report.
 */

const SURFACE = '.bc-conversation-pane';
const overlayEl = (page: Page) => page.getByTestId('drop-overlay');
const cards = (page: Page) => page.getByTestId('composer-attachment');

async function open(page: Page, viewport?: { width: number; height: number }) {
  const chat = await installChatFixture(page, { uploads: true });
  if (viewport !== undefined) await page.setViewportSize(viewport);
  await openChat(page);
  return chat;
}

/** A fresh drag session over the given files: dragenter, then drop. */
async function dropFiles(page: Page, files: Array<{ name: string; type: string; bytes?: Buffer }>) {
  await dragEvent(page, 'dragenter', files.length);
  await rawDrop(page, files);
}

/** A drop with NO dragenter — the stale-session case the room guard must ignore. */
async function staleDrop(page: Page, files: Array<{ name: string; type: string; bytes?: Buffer }>) {
  await rawDrop(page, files);
}

function rawDrop(page: Page, files: Array<{ name: string; type: string; bytes?: Buffer }>) {
  return page.evaluate(
    ({ files }) => {
      const data = new DataTransfer();
      for (const file of files) {
        const bytes = file.bytes === undefined ? new Uint8Array([137, 80, 78, 71]) : Uint8Array.from(atob(file.bytes), (c) => c.charCodeAt(0));
        data.items.add(new File([bytes], file.name, { type: file.type }));
      }
      const event = new DragEvent('drop', { bubbles: true, cancelable: true, dataTransfer: data });
      document.querySelector('.bc-conversation-pane')!.dispatchEvent(event);
      return Array.from(data.items).map((item) => item.kind);
    },
    { files: files.map((file) => ({ name: file.name, type: file.type, bytes: file.bytes?.toString('base64') })) },
  );
}

function dragEvent(page: Page, type: 'dragenter' | 'dragleave' | 'dragover', fileCount = 1) {
  return page.evaluate(
    ({ type, fileCount }) => {
      const data = new DataTransfer();
      for (let i = 0; i < fileCount; i++) data.items.add(new File([new Uint8Array([137, 80, 78, 71])], `f${i}.png`, { type: 'image/png' }));
      document.querySelector('.bc-conversation-pane')!.dispatchEvent(new DragEvent(type, { bubbles: true, cancelable: true, dataTransfer: data }));
    },
    { type, fileCount },
  );
}

test('TC-WEB-DND-001 a Files drag opens the overlay with the room name and a count badge', async ({ page }) => {
  await open(page);
  await dragEvent(page, 'dragenter', 3);

  const overlay = overlayEl(page);
  await expect(overlay).toBeVisible();
  await expect(overlay).toContainText('วางไฟล์ที่นี่');
  await expect(overlay).toContainText('Design studio · ออกแบบ'); // {room} filled in
  await expect(overlay).toContainText('รูปภาพ · วิดีโอ · เอกสาร');
  await expect(overlay).toHaveAttribute('data-count', '3');
});

test('TC-WEB-DND-002 the overlay hides when the drag leaves the surface', async ({ page }) => {
  await open(page);
  await dragEvent(page, 'dragenter');
  await expect(overlayEl(page)).toBeVisible();
  await dragEvent(page, 'dragleave');
  await expect(overlayEl(page)).toHaveCount(0);
});

test('TC-WEB-DND-003 crossing bubbles never flickers the overlay (depth counter)', async ({ page }) => {
  await open(page);
  await dragEvent(page, 'dragenter');
  await dragEvent(page, 'dragover'); // real drags keep dragover alive — feeds the watchdog
  await dragEvent(page, 'dragenter'); // a second dragenter pair from crossing a child
  await dragEvent(page, 'dragover');
  // an intra-surface leave carries relatedTarget (the element being entered)
  await page.evaluate(() => {
    const data = new DataTransfer();
    data.items.add(new File([new Uint8Array([137, 80, 78, 71])], 'x.png', { type: 'image/png' }));
    const pane = document.querySelector('.bc-conversation-pane')!;
    const event = new DragEvent('dragleave', { bubbles: true, cancelable: true, dataTransfer: data });
    Object.defineProperty(event, 'relatedTarget', { value: pane });
    pane.dispatchEvent(event);
  });
  await expect(overlayEl(page), 'one leave must not close a two-level drag').toBeVisible();
  await dragEvent(page, 'dragover');
  await page.evaluate(() => {
    const data = new DataTransfer();
    data.items.add(new File([new Uint8Array([137, 80, 78, 71])], 'x.png', { type: 'image/png' }));
    const pane = document.querySelector('.bc-conversation-pane')!;
    const event = new DragEvent('dragleave', { bubbles: true, cancelable: true, dataTransfer: data });
    Object.defineProperty(event, 'relatedTarget', { value: pane });
    pane.dispatchEvent(event);
  });
  await expect(overlayEl(page)).toHaveCount(0);
});

test('TC-WEB-DND-004 text drags never open the overlay', async ({ page }) => {
  await open(page);
  await page.evaluate(() => {
    const data = new DataTransfer();
    data.setData('text/plain', 'some selected words');
    document.querySelector('.bc-conversation-pane')!.dispatchEvent(new DragEvent('dragenter', { bubbles: true, cancelable: true, dataTransfer: data }));
  });
  await expect(overlayEl(page)).toHaveCount(0);
});

test('TC-WEB-DND-005 a multi-file drop stages every file in selection order and uploads each', async ({ page }) => {
  const chat = await open(page);
  const png = await readPng();

  await dropFiles(page, [
    { name: 'first.png', type: 'image/png', bytes: png },
    { name: 'second.png', type: 'image/png', bytes: png },
    { name: 'notes.txt', type: 'text/plain', bytes: Buffer.from('hello') },
  ]);

  await expect(cards(page)).toHaveCount(3);
  await expect(cards(page).first()).toContainText('first.png');
  await expect(cards(page).nth(1)).toContainText('second.png');
  await expect(cards(page).nth(2)).toContainText('notes.txt');
  await expect(cards(page).first()).toHaveAttribute('data-status', 'ready');
  expect(chat.uploadRequests.map((request) => request.filename)).toEqual(['first.png', 'second.png', 'notes.txt']);
});

test('TC-WEB-DND-006 a drop never auto-sends', async ({ page }) => {
  const chat = await open(page);
  const png = await readPng();
  await dropFiles(page, [{ name: 'dropped.png', type: 'image/png', bytes: png }]);
  await expect(cards(page).first()).toHaveAttribute('data-status', 'ready');
  await page.waitForTimeout(400);
  expect(chat.sentMessages, 'dropping must stage, never send').toHaveLength(0);
});

test('TC-WEB-DND-007 a drop outside the chat surface neither navigates nor attaches', async ({ page }) => {
  const chat = await open(page);
  const urlBefore = page.url();
  await page.evaluate(() => {
    const data = new DataTransfer();
    data.items.add(new File([new Uint8Array([137, 80, 78, 71])], 'outside.png', { type: 'image/png' }));
    window.dispatchEvent(new DragEvent('dragover', { bubbles: true, cancelable: true, dataTransfer: data }));
    document.body.dispatchEvent(new DragEvent('drop', { bubbles: true, cancelable: true, dataTransfer: data }));
  });
  await page.waitForTimeout(300);
  expect(page.url()).toBe(urlBefore);
  await expect(cards(page)).toHaveCount(0);
  expect(chat.uploadRequests).toHaveLength(0);
});

test('TC-WEB-DND-008 a folder-only drop is rejected with one friendly summary', async ({ page }) => {
  const chat = await open(page);
  await dropFiles(page, [{ name: 'reports', type: '', bytes: Buffer.alloc(0) }]);
  await expect(cards(page)).toHaveCount(0);
  const summary = page.getByTestId('attach-reject-summary');
  await expect(summary).toBeVisible();
  await expect(summary).toContainText('1 ไฟล์แนบไม่ได้');
  await expect(summary).toContainText('ไม่รองรับการวางโฟลเดอร์');
  expect(chat.uploadRequests).toHaveLength(0);
});

test('TC-WEB-DND-009 a mixed folder + files drop stages the files and lists only the folder', async ({ page }) => {
  const chat = await open(page);
  const png = await readPng();
  await dropFiles(page, [
    { name: 'reports', type: '', bytes: Buffer.alloc(0) },
    { name: 'kept.png', type: 'image/png', bytes: png },
  ]);
  await expect(cards(page)).toHaveCount(1);
  await expect(cards(page).first()).toContainText('kept.png');
  await expect(page.getByTestId('attach-reject-summary')).toContainText('reports');
  expect(chat.uploadRequests.map((request) => request.filename)).toEqual(['kept.png']);
});

test('TC-WEB-DND-010 a room change mid-drag attaches nothing', async ({ page }) => {
  const chat = await open(page);
  await dragEvent(page, 'dragenter');
  await expect(overlayEl(page)).toBeVisible();

  await page.goto('/rooms/ui-direct');
  await expect(page.getByTestId('message-list')).toBeVisible();
  await expect(overlayEl(page)).toHaveCount(0);

  await staleDrop(page, [{ name: 'lost.png', type: 'image/png' }]);
  await expect(cards(page)).toHaveCount(0);
  expect(chat.uploadRequests).toHaveLength(0);
});

test('TC-WEB-DND-011 Escape resets a half-open drag session', async ({ page }) => {
  await open(page);
  await dragEvent(page, 'dragenter');
  await expect(overlayEl(page)).toBeVisible();
  await page.keyboard.press('Escape');
  await expect(overlayEl(page)).toHaveCount(0);
});

test('TC-WEB-DND-016 a drag whose leave never arrives cannot strand the overlay (watchdog)', async ({ page }) => {
  await open(page);
  // dragenter with no follow-up dragover: the element that received it
  // unmounted mid-drag (new message, typing indicator) — the stranded overlay
  // must clear itself instead of sticking until the next real drag.
  await dragEvent(page, 'dragenter');
  await expect(overlayEl(page)).toBeVisible();
  await expect(overlayEl(page)).toHaveCount(0, { timeout: 2_000 });
});

test('TC-WEB-DND-017 a leave with an outside relatedTarget resets immediately', async ({ page }) => {
  await open(page);
  await dragEvent(page, 'dragenter'); // surface: depth 1
  await dragEvent(page, 'dragenter'); // child bubble: depth 2
  await page.evaluate(() => {
    const data = new DataTransfer();
    data.items.add(new File([new Uint8Array([137, 80, 78, 71])], 'x.png', { type: 'image/png' }));
    const child = document.querySelector('[data-seq="40"] .bc-message-bubble')!;
    const event = new DragEvent('dragleave', { bubbles: true, cancelable: true, dataTransfer: data });
    Object.defineProperty(event, 'relatedTarget', { value: document.body });
    child.dispatchEvent(event);
  });
  await expect(overlayEl(page), 'the drag visibly left the surface via body — depth 1 must not strand it').toHaveCount(0);
});

test('TC-WEB-DND-015 a stationary hover before release still drops (watchdog does not eat the gap)', async ({ page }) => {
  const chat = await open(page);
  const png = await readPng();
  await dragEvent(page, 'dragenter');
  // a stationary pointer produces no dragover for 500-600ms; the session must survive the gap
  await page.waitForTimeout(600);
  await dragEvent(page, 'dragover');
  await expect(overlayEl(page), 'a dragover after a quiet gap re-arms the session').toBeVisible();
  await dropFiles(page, [{ name: 'stationary.png', type: 'image/png', bytes: png }]);
  await expect(cards(page)).toHaveCount(1);
  await expect(cards(page).first()).toHaveAttribute('data-status', 'ready');
  expect(chat.uploadRequests.map((r) => r.filename)).toEqual(['stationary.png']);
});

test('TC-WEB-DND-018 after a long quiet gap the next dragover re-arms and the drop lands', async ({ page }) => {
  const chat = await open(page);
  const png = await readPng();
  await dragEvent(page, 'dragenter');
  await page.waitForTimeout(1100); // watchdog may reset; the next dragover must re-arm
  await dragEvent(page, 'dragover');
  await expect(overlayEl(page)).toBeVisible();
  await dropFiles(page, [{ name: 'late.png', type: 'image/png', bytes: png }]);
  await expect(cards(page)).toHaveCount(1);
  expect(chat.uploadRequests.map((r) => r.filename)).toEqual(['late.png']);
});

test('TC-WEB-DND-021 a null-relatedTarget leave defers the reset (Safari crossings)', async ({ page }) => {
  await open(page);
  await dragEvent(page, 'dragenter');
  await page.evaluate(() => {
    const data = new DataTransfer();
    data.items.add(new File([new Uint8Array([137, 80, 78, 71])], 'x.png', { type: 'image/png' }));
    const pane = document.querySelector('.bc-conversation-pane')!;
    const event = new DragEvent('dragleave', { bubbles: true, cancelable: true, dataTransfer: data });
    Object.defineProperty(event, 'relatedTarget', { value: null });
    pane.dispatchEvent(event);
  });
  // Safari reports relatedTarget === null on EVERY intra-surface crossing;
  // the reset must wait a beat for the crossing dragenter/dragover.
  await page.waitForTimeout(20);
  await expect(overlayEl(page), 'still open during the deferral window').toBeVisible();
  await expect(overlayEl(page), 'and gone once nothing re-enters').toHaveCount(0, { timeout: 2_000 });
});

test('TC-WEB-DND-012 the overlay never intercepts the pointer', async ({ page }) => {
  await open(page);
  await dragEvent(page, 'dragenter');
  await expect(overlayEl(page)).toBeVisible();
  const hit = await page.evaluate(() => {
    const overlay = document.querySelector('[data-testid="drop-overlay"]')!;
    const box = overlay.getBoundingClientRect();
    const target = document.elementFromPoint(box.left + box.width / 2, box.top + box.height / 2);
    return { hitIsOverlay: target === overlay, pointerEvents: getComputedStyle(overlay).pointerEvents };
  });
  expect(hit.pointerEvents).toBe('none');
  expect(hit.hitIsOverlay, 'elementFromPoint must see through the overlay').toBe(false);
});

test('TC-WEB-DND-013 mobile viewport shows the overlay with the tight inset', async ({ page }) => {
  await open(page, { width: 390, height: 844 });
  await dragEvent(page, 'dragenter', 2);
  const overlay = overlayEl(page);
  await expect(overlay).toBeVisible();
  await expect(overlay).toHaveAttribute('data-count', '2');
  const box = await overlay.boundingBox();
  expect(box).not.toBeNull();
  expect(box!.x).toBeGreaterThanOrEqual(8); // 10px inset minus the 2px border
});

test('TC-WEB-DND-014 dark scheme overlay renders (surface flips, accent stays)', async ({ page }) => {
  await open(page);
  await page.emulateMedia({ colorScheme: 'dark' });
  await dragEvent(page, 'dragenter');
  await expect(overlayEl(page)).toBeVisible();
  const surface = await overlayEl(page).evaluate((el) => getComputedStyle(el).backgroundColor);
  expect(surface).toBe('rgba(23, 30, 36, 0.92)');
});
