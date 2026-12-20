import { useEffect, useRef, useState } from 'react';
import type { DragEvent as ReactDragEvent, RefObject } from 'react';

/**
 * FR-WEB-DND — the drag engine for the conversation surface.
 *
 * A depth counter keeps the overlay stable while the pointer crosses bubbles
 * (dragenter/dragleave pairs fire per child). Only `Files` drags open the
 * overlay; text, URL and internal UI drags pass through untouched. A
 * window-level guard keeps a drop outside the chat surface from navigating
 * the tab away or attaching anything. Room identity is captured at dragenter
 * and checked at drop: a room change mid-drag resets the session and
 * attaches nothing.
 */
export interface ChatFileDrop {
  /** True while a Files drag is over the surface — drives the overlay. */
  active: boolean;
  /** File count the browser exposes for the drag, or null when it does not. */
  count: number | null;
  handlers: {
    onDragEnter: (event: ReactDragEvent<HTMLElement>) => void;
    onDragOver: (event: ReactDragEvent<HTMLElement>) => void;
    onDragLeave: (event: ReactDragEvent<HTMLElement>) => void;
    onDrop: (event: ReactDragEvent<HTMLElement>) => void;
    onDragEnd: (event: ReactDragEvent<HTMLElement>) => void;
  };
}

const carriesFiles = (event: ReactDragEvent<HTMLElement>): boolean =>
  Array.from(event.dataTransfer?.types ?? []).includes('Files');

/** One classification per drag item: a real file, or a rejected folder name. */
export interface DroppedPayload {
  files: File[];
  folders: string[];
}

export function takeDropPayload(event: ReactDragEvent<HTMLElement>): DroppedPayload {
  const files: File[] = [];
  const folders: string[] = [];
  const items = Array.from(event.dataTransfer?.items ?? []);
  for (const item of items) {
    if (item.kind !== 'file') continue;
    // webkitGetAsEntry is only valid while the event is dispatching — read it now.
    const entry = typeof item.webkitGetAsEntry === 'function' ? item.webkitGetAsEntry() : null;
    if (entry !== null && entry.isDirectory) {
      folders.push(entry.name);
      continue;
    }
    const file = item.getAsFile();
    if (file === null) continue;
    if (entry === null && file.type === '' && file.size === 0 && !file.name.includes('.')) {
      // No entries API (or a synthetic drop): a zero-byte, mime-less, extension-less
      // "file" is how OS folders look when a real entry is not available.
      folders.push(file.name);
      continue;
    }
    files.push(file);
  }
  return { files, folders };
}

export function useChatFileDrop(options: {
  roomId: string;
  surfaceRef: RefObject<HTMLElement | null>;
  onFiles: (payload: DroppedPayload) => void;
}): ChatFileDrop {
  const { roomId, surfaceRef, onFiles } = options;
  const [active, setActive] = useState(false);
  const [count, setCount] = useState<number | null>(null);
  const depth = useRef(0);
  const dragRoom = useRef<string | null>(null);
  const lastDragOver = useRef(0);
  const watchdog = useRef<number | null>(null);
  const leaveTimer = useRef<number | null>(null);

  const reset = () => {
    depth.current = 0;
    dragRoom.current = null;
    lastDragOver.current = 0;
    if (watchdog.current !== null) {
      window.clearInterval(watchdog.current);
      watchdog.current = null;
    }
    if (leaveTimer.current !== null) {
      window.clearTimeout(leaveTimer.current);
      leaveTimer.current = null;
    }
    setActive(false);
    setCount(null);
  };

  // cancels a pending deferred reset — a crossing dragenter/dragover means
  // the null-relatedTarget leave was just Safari's per-crossing artifact
  const cancelDeferredReset = () => {
    if (leaveTimer.current !== null) {
      window.clearTimeout(leaveTimer.current);
      leaveTimer.current = null;
    }
  };

  // ~1s without a dragover while the overlay is open → the drag is over
  // somewhere the surface never saw (unmount-missed leave, lost dragend).
  // The spec cadence for a stationary pointer is 350ms ±200ms, so the
  // threshold must sit above the ~550ms worst case; onDragOver re-arms.
  const startWatchdog = () => {
    if (watchdog.current === null) {
      watchdog.current = window.setInterval(() => {
        if (lastDragOver.current !== 0 && Date.now() - lastDragOver.current > 1000) reset();
      }, 150);
    }
  };

  const onDragEnter = (event: ReactDragEvent<HTMLElement>) => {
    if (!carriesFiles(event)) return;
    depth.current += 1;
    dragRoom.current ??= roomId;
    const items = event.dataTransfer?.items;
    setCount(items !== undefined && items.length > 0 ? items.length : null);
    lastDragOver.current = Date.now();
    cancelDeferredReset();
    startWatchdog();
    setActive(true);
  };

  const onDragOver = (event: ReactDragEvent<HTMLElement>) => {
    if (!carriesFiles(event)) return;
    // Without preventDefault the browser opens the dropped file instead.
    event.preventDefault();
    if (event.dataTransfer !== null) event.dataTransfer.dropEffect = 'copy';
    // TC-WEB-DND-015/018 — a dragover after a quiet gap re-arms the session:
    // a stationary pointer fires dragover only every ~350ms, so the watchdog
    // (1s) may have reset while the user is still hovering. ??= keeps the
    // room captured at dragenter; the [roomId] effect handles real room
    // changes.
    dragRoom.current ??= roomId;
    const items = event.dataTransfer?.items;
    setCount(items !== undefined && items.length > 0 ? items.length : null);
    lastDragOver.current = Date.now();
    cancelDeferredReset();
    startWatchdog();
    setActive(true);
  };

  const onDragLeave = (event: ReactDragEvent<HTMLElement>) => {
    if (!carriesFiles(event)) return;
    const related = event.relatedTarget as Node | null;
    if (related !== null && surfaceRef.current !== null && surfaceRef.current.contains(related)) {
      depth.current -= 1;
      if (depth.current <= 0) reset();
      return;
    }
    if (related === null) {
      // Safari/WebKit: relatedTarget is null on EVERY intra-surface crossing,
      // so the reset is deferred ~50ms and cancelled by the crossing
      // dragenter/dragover. Null also covers leaving the window — the same
      // beat is harmless there.
      cancelDeferredReset();
      leaveTimer.current = window.setTimeout(() => {
        leaveTimer.current = null;
        reset();
      }, 50);
      return;
    }
    reset();
  };

  const onDrop = (event: ReactDragEvent<HTMLElement>) => {
    if (!carriesFiles(event)) return;
    event.preventDefault();
    const payload = takeDropPayload(event);
    const sameRoom = dragRoom.current === roomId;
    reset();
    if (!sameRoom) return;
    onFiles(payload);
  };

  const onDragEnd = () => reset();

  // Window-level guard: a Files drop anywhere outside the chat surface must
  // neither navigate the tab nor attach. Escape, tab blur and tab hiding
  // reset a half-open drag session.
  useEffect(() => {
    const onWindowDragOver = (event: DragEvent) => {
      if (Array.from(event.dataTransfer?.types ?? []).includes('Files')) event.preventDefault();
    };
    const onWindowDrop = (event: DragEvent) => {
      if (!Array.from(event.dataTransfer?.types ?? []).includes('Files')) return;
      event.preventDefault();
      const withinSurface = surfaceRef.current !== null && event.target instanceof Node && surfaceRef.current.contains(event.target);
      if (withinSurface) return; // the surface handler owns this drop
      reset();
    };
    const onKeyDown = (event: KeyboardEvent) => {
      if (event.key === 'Escape') reset();
    };
    const onBlur = () => reset();
    const onVisibility = () => {
      if (document.visibilityState === 'hidden') reset();
    };
    window.addEventListener('dragover', onWindowDragOver);
    window.addEventListener('drop', onWindowDrop);
    window.addEventListener('keydown', onKeyDown);
    window.addEventListener('blur', onBlur);
    document.addEventListener('visibilitychange', onVisibility);
    return () => {
      window.removeEventListener('dragover', onWindowDragOver);
      window.removeEventListener('drop', onWindowDrop);
      window.removeEventListener('keydown', onKeyDown);
      window.removeEventListener('blur', onBlur);
      document.removeEventListener('visibilitychange', onVisibility);
      if (watchdog.current !== null) window.clearInterval(watchdog.current);
      if (leaveTimer.current !== null) window.clearTimeout(leaveTimer.current);
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps -- reset is stable (closes over setters only)
  }, [surfaceRef]);

  // Room change mid-drag: the session dies with the room it started in.
  useEffect(() => {
    reset();
    // eslint-disable-next-line react-hooks/exhaustive-deps -- roomId changes only
  }, [roomId]);

  return {
    active,
    count,
    handlers: { onDragEnter, onDragOver, onDragLeave, onDrop, onDragEnd },
  };
}
