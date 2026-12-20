import type { Page } from '@playwright/test';

/**
 * FR-WEB-DND — synthetic Files drags for the e2e suite. A browser cannot
 * synthesize a real OS drag; these dispatch real DragEvents with DataTransfer
 * payloads against the conversation pane. `webkitGetAsEntry` is null on such
 * items, so folder detection runs on the zero-byte/no-mime fallback heuristic.
 */

export interface SyntheticDropFile {
  name: string;
  type: string;
  bytes?: Buffer;
}

export function dragEvent(page: Page, type: 'dragenter' | 'dragleave' | 'dragover', fileCount = 1): Promise<void> {
  return page.evaluate(
    ({ type, fileCount }) => {
      const data = new DataTransfer();
      for (let i = 0; i < fileCount; i++) data.items.add(new File([new Uint8Array([137, 80, 78, 71])], `f${i}.png`, { type: 'image/png' }));
      document.querySelector('.bc-conversation-pane')!.dispatchEvent(new DragEvent(type, { bubbles: true, cancelable: true, dataTransfer: data }));
    },
    { type, fileCount },
  );
}

export function rawDrop(page: Page, files: SyntheticDropFile[]): Promise<unknown> {
  return page.evaluate(
    ({ files }) => {
      const data = new DataTransfer();
      for (const file of files) {
        const bytes = file.bytes === undefined ? new Uint8Array([137, 80, 78, 71]) : (() => { try { return Uint8Array.from(atob(file.bytes), (c) => c.charCodeAt(0)); } catch (e) { throw new Error('ATOB-FAIL input=[' + String(file.bytes).slice(0, 48) + '] len=' + String(file.bytes).length + ' type=' + typeof file.bytes); } })();
        data.items.add(new File([bytes], file.name, { type: file.type }));
      }
      const event = new DragEvent('drop', { bubbles: true, cancelable: true, dataTransfer: data });
      document.querySelector('.bc-conversation-pane')!.dispatchEvent(event);
      return Array.from(data.items).map((item) => item.kind);
    },
    { files: files.map((file) => ({ name: file.name, type: file.type, bytes: file.bytes?.toString('base64') })) },
  );
}

/** A fresh drag session over the given files: dragenter, then drop. */
export async function dropFiles(page: Page, files: SyntheticDropFile[]): Promise<void> {
  await dragEvent(page, 'dragenter', files.length);
  await rawDrop(page, files);
}

/** A drop with NO dragenter — the stale-session case the room guard must ignore. */
export async function staleDrop(page: Page, files: SyntheticDropFile[]): Promise<void> {
  await rawDrop(page, files);
}

/**
 * Two DataTransfers sharing the SAME File instances: the second drop is a
 * byte-identical duplicate of the first by construction (same name, size,
 * lastModified and type).
 */
export async function dropSameFilesTwice(page: Page, files: SyntheticDropFile[]): Promise<void> {
  // The SAME File objects across both drops, so name+size+lastModified+type
  // are byte-identical by construction. The two drops are separate drag
  // sessions (each with its own dragenter) and separated by a render, which
  // is what a real user re-dropping the same file looks like.
  await page.evaluate(
    ({ files }) => {
      const shared = files.map((file) => {
        const bytes = file.bytes === undefined ? new Uint8Array([137, 80, 78, 71]) : Uint8Array.from(atob(file.bytes), (c) => c.charCodeAt(0));
        return new File([bytes], file.name, { type: file.type });
      });
      (window as unknown as { __dndShared: File[] }).__dndShared = shared;
      const fire = () => {
        const enter = new DataTransfer();
        for (const file of shared) enter.items.add(file);
        document.querySelector('.bc-conversation-pane')!.dispatchEvent(new DragEvent('dragenter', { bubbles: true, cancelable: true, dataTransfer: enter }));
        const drop = new DataTransfer();
        for (const file of shared) drop.items.add(file);
        document.querySelector('.bc-conversation-pane')!.dispatchEvent(new DragEvent('drop', { bubbles: true, cancelable: true, dataTransfer: drop }));
      };
      fire();
    },
    { files: files.map((file) => ({ name: file.name, type: file.type, bytes: file.bytes?.toString('base64') })) },
  );
  await page.waitForTimeout(150);
  await page.evaluate(() => {
    const shared = (window as unknown as { __dndShared: File[] }).__dndShared;
    const enter = new DataTransfer();
    for (const file of shared) enter.items.add(file);
    document.querySelector('.bc-conversation-pane')!.dispatchEvent(new DragEvent('dragenter', { bubbles: true, cancelable: true, dataTransfer: enter }));
    const drop = new DataTransfer();
    for (const file of shared) drop.items.add(file);
    document.querySelector('.bc-conversation-pane')!.dispatchEvent(new DragEvent('drop', { bubbles: true, cancelable: true, dataTransfer: drop }));
  });
}
