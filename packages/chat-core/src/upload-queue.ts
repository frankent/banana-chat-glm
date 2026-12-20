/**
 * FR-WEB-DND — the pure half of the composer's attachment pipeline: the
 * 3-slot upload queue (selection order is both display order and send order),
 * duplicate detection within one tray, and the byte formatter the tray cards
 * share. The React side (useUploader) owns state, aborts and blob URLs; this
 * module only decides what starts when and what counts as a duplicate.
 */

export interface QueueTask {
  id: string;
}

export interface UploadQueue<T extends QueueTask> {
  push(...tasks: T[]): void;
  /** A retry jumps the line: the user explicitly asked for this one next. */
  pushFront(task: T): void;
  /** Only affects tasks that have not started; aborting a running upload is the caller's job. */
  cancelQueued(id: string): void;
  cancelAllQueued(): void;
  stats(): { active: number; queued: number };
}

export function createUploadQueue<T extends QueueTask>(options: {
  concurrency?: number;
  run: (task: T) => Promise<void>;
}): UploadQueue<T> {
  const concurrency = Math.max(1, options.concurrency ?? 3);
  const pending: T[] = [];
  const cancelled = new Set<string>();
  let active = 0;

  const pump = (): void => {
    while (active < concurrency && pending.length > 0) {
      const task = pending.shift()!;
      if (cancelled.has(task.id)) {
        cancelled.delete(task.id);
        continue;
      }
      active++;
      void Promise.resolve()
        .then(() => options.run(task))
        .catch(() => undefined)
        .finally(() => {
          active--;
          pump();
        });
    }
  };

  return {
    push(...tasks) {
      pending.push(...tasks);
      pump();
    },
    pushFront(task) {
      pending.unshift(task);
      pump();
    },
    cancelQueued(id) {
      // Only queued ids enter the set — marking a running task would leak it
      // in the set forever (running tasks never pass the shift check).
      if (pending.some((task) => task.id === id)) cancelled.add(id);
    },
    cancelAllQueued() {
      pending.length = 0;
      cancelled.clear();
    },
    stats() {
      return { active, queued: pending.filter((task) => !cancelled.has(task.id)).length };
    },
  };
}

/** Two staged files are the same upload when all four identity parts match. */
export function stagedFileKey(file: { name: string; size: number; lastModified: number; type: string }): string {
  return `${file.name}\u0000${file.size}\u0000${file.lastModified}\u0000${file.type}`;
}

/**
 * Indices into `incoming` that duplicate something already in the tray
 * (`existing`) or an earlier file of the same drop. Duplicates are staged
 * anyway — the caller warns instead of silently dropping.
 */
export function findDuplicateIndices<T extends { name: string; size: number; lastModified: number; type: string }>(
  incoming: T[],
  existing: T[],
): number[] {
  const seen = new Set(existing.map(stagedFileKey));
  const duplicates: number[] = [];
  incoming.forEach((file, index) => {
    const key = stagedFileKey(file);
    if (seen.has(key)) duplicates.push(index);
    seen.add(key);
  });
  return duplicates;
}

/** One formatter for tray cards, so '1536' never reads as raw bytes again. */
export function formatBytes(bytes: number): string {
  if (bytes < 1024) return `${bytes} B`;
  const units = ['KB', 'MB', 'GB', 'TB'];
  let value = bytes;
  let unit = -1;
  do {
    value /= 1024;
    unit++;
  } while (value >= 1024 && unit < units.length - 1);
  const text = value >= 10 ? String(Math.round(value)) : value.toFixed(1);
  return `${text} ${units[unit]}`;
}
