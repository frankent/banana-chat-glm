import { describe, it, expect, vi } from 'vitest';
import { createUploadQueue, stagedFileKey, findDuplicateIndices, formatBytes } from './upload-queue.js';

interface TestTask { id: string }

/** A queue whose runs are externally resolved, so concurrency is observable. */
function deferred() {
  let resolve!: () => void;
  const done = new Promise<void>((r) => { resolve = r; });
  return { done, resolve };
}

describe('createUploadQueue', () => {
  it('never runs more than the concurrency cap', async () => {
    let running = 0;
    let peak = 0;
    const gates = [deferred(), deferred(), deferred(), deferred()];
    let next = 0;
    const queue = createUploadQueue<TestTask>({
      concurrency: 3,
      run: () => {
        running++;
        peak = Math.max(peak, running);
        return gates[next++]!.done.then(() => { running--; });
      },
    });
    queue.push({ id: 'a' }, { id: 'b' }, { id: 'c' }, { id: 'd' });
    await vi.waitFor(() => expect(peak).toBe(3));
    expect(queue.stats().active).toBe(3);
    expect(queue.stats().queued).toBe(1);
    gates[0]!.resolve();
    gates[1]!.resolve();
    gates[2]!.resolve();
    await vi.waitFor(() => expect(queue.stats().active).toBe(1));
    gates[3]!.resolve();
    await vi.waitFor(() => expect(queue.stats()).toEqual({ active: 0, queued: 0 }));
    expect(peak).toBe(3);
  });

  it('starts tasks in the order they were pushed', async () => {
    const started: string[] = [];
    const gates = [deferred(), deferred()];
    let next = 0;
    const queue = createUploadQueue<TestTask>({
      concurrency: 1,
      run: () => {
        started.push(['first', 'second'][next++]!);
        return gates[next - 1]!.done;
      },
    });
    queue.push({ id: 'first' }, { id: 'second' });
    await vi.waitFor(() => expect(started).toEqual(['first']));
    gates[0]!.resolve();
    await vi.waitFor(() => expect(started).toEqual(['first', 'second']));
  });

  it('never starts a cancelled queued task', async () => {
    const started: string[] = [];
    const gate = deferred();
    const queue = createUploadQueue<TestTask>({
      concurrency: 1,
      run: (task) => {
        started.push(task.id);
        return gate.done;
      },
    });
    queue.push({ id: 'held' }, { id: 'cancelled' }, { id: 'after' });
    queue.cancelQueued('cancelled');
    gate.resolve();
    await vi.waitFor(() => expect(started).toEqual(['held', 'after']));
    expect(started).not.toContain('cancelled');
  });

  it('pushFront runs before the older queue', async () => {
    const started: string[] = [];
    const gate = deferred();
    const queue = createUploadQueue<TestTask>({
      concurrency: 1,
      run: (task) => {
        started.push(task.id);
        return gate.done;
      },
    });
    queue.push({ id: 'old' });
    await vi.waitFor(() => expect(started).toEqual(['old']));
    queue.push({ id: 'old2' });
    queue.pushFront({ id: 'urgent' });
    gate.resolve();
    await vi.waitFor(() => expect(started).toEqual(['old', 'urgent', 'old2']));
  });

  it('a throwing run does not stall the queue', async () => {
    const gate = deferred();
    const started: string[] = [];
    const queue = createUploadQueue<TestTask>({
      concurrency: 1,
      run: (task) => {
        started.push(task.id);
        if (task.id === 'boom') return Promise.reject(new Error('boom'));
        return gate.done;
      },
    });
    queue.push({ id: 'boom' }, { id: 'next' });
    gate.resolve();
    await vi.waitFor(() => expect(started).toEqual(['boom', 'next']));
  });

  it('cancelQueued ignores ids that are already running (no set leak)', async () => {
    const gate = deferred();
    const started: string[] = [];
    const queue = createUploadQueue<TestTask>({
      concurrency: 1,
      run: (task) => {
        started.push(task.id);
        return gate.done;
      },
    });
    queue.push({ id: 'running' });
    await vi.waitFor(() => expect(started).toEqual(['running']));
    queue.cancelQueued('running'); // a running task is not the queue's to cancel
    gate.resolve();
    await vi.waitFor(() => expect(queue.stats()).toEqual({ active: 0, queued: 0 }));
    expect(started).toEqual(['running']);
  });

  it('cancelAllQueued drains everything not yet running', async () => {
    const gate = deferred();
    const started: string[] = [];
    const queue = createUploadQueue<TestTask>({
      concurrency: 1,
      run: (task) => {
        started.push(task.id);
        return gate.done;
      },
    });
    queue.push({ id: 'running' }, { id: 'q1' }, { id: 'q2' });
    await vi.waitFor(() => expect(started).toEqual(['running']));
    queue.cancelAllQueued();
    gate.resolve();
    await vi.waitFor(() => expect(queue.stats()).toEqual({ active: 0, queued: 0 }));
    expect(started).toEqual(['running']);
  });
});

describe('stagedFileKey / findDuplicateIndices', () => {
  const file = (over: Partial<{ name: string; size: number; lastModified: number; type: string }> = {}) => ({
    name: 'a.png', size: 10, lastModified: 100, type: 'image/png', ...over,
  });

  it('keys on name, size, lastModified and type', () => {
    expect(stagedFileKey(file())).toBe(stagedFileKey(file()));
    expect(stagedFileKey(file())).not.toBe(stagedFileKey(file({ name: 'b.png' })));
    expect(stagedFileKey(file())).not.toBe(stagedFileKey(file({ size: 11 })));
    expect(stagedFileKey(file())).not.toBe(stagedFileKey(file({ lastModified: 101 })));
    expect(stagedFileKey(file())).not.toBe(stagedFileKey(file({ type: 'image/jpeg' })));
  });

  it('flags incoming files that duplicate the tray or an earlier incoming file', () => {
    const tray = [file()];
    const incoming = [file(), file({ name: 'b.png' }), file()];
    expect(findDuplicateIndices(incoming, tray)).toEqual([0, 2]);
  });

  it('does not flag files that differ in any key part', () => {
    const tray = [file()];
    const incoming = [file({ lastModified: 999 }), file({ type: '' })];
    expect(findDuplicateIndices(incoming, tray)).toEqual([]);
  });
});

describe('formatBytes', () => {
  it('uses the unit a person would read out loud', () => {
    expect(formatBytes(0)).toBe('0 B');
    expect(formatBytes(999)).toBe('999 B');
    expect(formatBytes(1024)).toBe('1.0 KB');
    expect(formatBytes(1536)).toBe('1.5 KB');
    expect(formatBytes(5 * 1024 * 1024)).toBe('5.0 MB');
    expect(formatBytes(3.5 * 1024 * 1024 * 1024)).toBe('3.5 GB');
  });
});
