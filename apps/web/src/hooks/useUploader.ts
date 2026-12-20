import { useCallback, useMemo, useRef, useState } from 'react';
import type { Attachment, AttachmentKind, AttachmentStatus, UploadTicket } from '@banana-chat/shared';
import { uploadTicket, createUploadQueue, findDuplicateIndices, type QueueTask } from '@banana-chat/chat-core';
import { ApiError } from '@banana-chat/api-client';
import { endpoints } from '../lib/api';
import { videoPreview } from '../lib/video-poster';

/** FR-WEB-DND — attachment uploads run 3 at a time; the rest queue in selection order. */
export const UPLOAD_CONCURRENCY = 3;

/**
 * FR-PCHAT-011/020 — where the ticket/complete/poll calls go.
 *
 * Public Chat uploads use different endpoints on both of its surfaces (the
 * visitor has no session and addresses everything by its 64-hex code; the agent
 * addresses the public-chat room, not a `rooms` row), but the parts that must
 * NOT drift — the extension screen, the mime→kind mapping, the chunked PUT and
 * the processing poll — are the same code. Injecting the three calls keeps one
 * copy of that logic instead of three.
 *
 * DEC-072 — injecting a driver is also what marks an upload as public-chat, and
 * the public-chat surface screens the markup family on top of the shared list.
 * That is the single deliberate difference; see PUBLIC_CHAT_BLOCKED below.
 */
export interface UploadDriver {
  create(input: { kind: 'image' | 'video' | 'file'; filename: string; mime_type: string; size_bytes: number }): Promise<UploadTicket>;
  /**
   * Only `status` is read, because the Public Chat completion endpoints answer
   * `{attachment:{id,status}}` rather than a fully serialised attachment row.
   */
  complete(attachmentId: string, parts?: { part_number: number; etag: string }[]): Promise<{ attachment: { status: AttachmentStatus } }>;
  /** Omitted where no read-back endpoint exists (the visitor tier has none). */
  poll?(attachmentId: string): Promise<{ attachment: { status: AttachmentStatus } }>;
}

export interface StagedUpload {
  localId: string;
  filename: string;
  kind: AttachmentKind;
  size: number;
  previewUrl: string | null;
  status: 'queued' | 'creating' | 'uploading' | 'processing' | 'ready' | 'error';
  attachmentId: string | null;
  /** i18n key (chat.attach.*) — the card maps it through the catalog, never raw backend text. */
  error: string | null;
  /** FR-WEB-DND — real uploaded-byte fraction while `uploading`, null otherwise. */
  progress: number | null;
  /** Best-effort video metadata duration (ms), patched in when the poster resolves. */
  durationMs: number | null;
  /** Same name+size+lastModified+type as another staged file; staged anyway, warned. */
  duplicate: boolean;
  /** The server refused this file itself (blocked type, too large) — retry cannot help. */
  permanent: boolean;
  /** Kept so retry can start the upload again without the user re-picking. */
  file: File | null;
}

export interface StagedRejection {
  name: string;
  reason: 'type' | 'folder';
}

/**
 * DEC-072 — MIRROR of the server floor `upload.file.blocked_extensions`
 * (SettingsService::DEFAULTS). Re-synced by hand, and by hand is the only
 * option available from here: the server list is a PHP default an admin can
 * override at runtime, there is no endpoint that ships it to the client, and
 * the one place a single shared copy could live for both web and mobile —
 * `packages/chat-core/src/upload.ts` — is outside this change's ownership.
 * Hoisting these two arrays there is the real fix and is filed as such.
 *
 * This is a UX shortcut, NEVER the control: the server re-checks every
 * extension, plus the DECLARED mime at ticket time and the SNIFFED mime at
 * complete time, which is what actually holds. Drifting behind the server list
 * therefore shows a worse error message, not a hole.
 */
const BLOCKED = [
  'html', 'htm', 'shtml', 'shtm', 'hta', 'htc', 'mhtml', 'mht',
  'js', 'mjs', 'cjs', 'jse', 'vbs', 'vbe', 'wsf', 'wsh', 'ps1',
  'exe', 'bat', 'cmd', 'sh', 'msi', 'scr', 'jar', 'com',
  'lnk', 'scf', 'url', 'reg', 'cpl',
];

/**
 * DEC-072 — the markup family, refused ON THE PUBLIC CHAT SURFACE ONLY, mirror
 * of InlineSafety::PUBLIC_CHAT_BLOCKED_EXTENSIONS.
 *
 * Internal uploads accept these on purpose (FR-MEDIA-004/005 spec SVG sharing;
 * a stored SVG is made inert by the forced `Content-Disposition: attachment` at
 * read time), so this list must not be folded into BLOCKED above.
 */
const PUBLIC_CHAT_BLOCKED = [
  'html', 'htm', 'xhtml', 'xht', 'shtml', 'shtm', 'hta', 'htc',
  'svg', 'svgz', 'xml', 'xsl', 'xslt', 'mhtml', 'mht',
];

/**
 * Server-side (InlineSafety::normalizeExtension) Windows and several object
 * stores strip trailing dots and spaces, so "evil.html " is really evil.html.
 * Normalise the same way here or the client message disagrees with the 422.
 */
function extensionOf(filename: string): string {
  const trimmed = filename.trim().replace(/[.\s]+$/, '');
  const dot = trimmed.lastIndexOf('.');
  return dot === -1 ? '' : trimmed.slice(dot + 1).toLowerCase();
}

/** 'avatar' is absent by construction — it is not a message attachment kind. */
function kindFor(file: File): Exclude<AttachmentKind, 'avatar'> {
  if (file.type.startsWith('image/') && file.type !== 'image/svg+xml') return 'image';
  if (file.type.startsWith('video/')) return 'video';
  return 'file';
}

/**
 * FR-MEDIA-001 client flow: create ticket → PUT bytes → complete →
 * (poll until ready — the worker is fast; attachment.ready events exist
 * server-side but polling keeps the composer self-contained).
 */
export function useUploader(slug: string, driver?: UploadDriver) {
  const [staged, setStaged] = useState<StagedUpload[]>([]);
  const [rejections, setRejections] = useState<StagedRejection[]>([]);
  const stagedRef = useRef(staged);
  stagedRef.current = staged;
  // held in a ref so an inline driver object does not re-create uploadOne on
  // every render (and so an in-flight upload keeps the driver it started with)
  const driverRef = useRef<UploadDriver | undefined>(driver);
  driverRef.current = driver;
  const controllers = useRef(new Map<string, AbortController>());
  const lastProgressAt = useRef(new Map<string, number>());

  const patch = useCallback((localId: string, changes: Partial<StagedUpload>) => {
    setStaged((current) => current.map((s) => (s.localId === localId ? { ...s, ...changes } : s)));
  }, []);

  const revoke = useCallback((localId: string) => {
    const entry = stagedRef.current.find((s) => s.localId === localId);
    if (entry?.previewUrl !== null && entry?.previewUrl !== undefined) URL.revokeObjectURL(entry.previewUrl);
  }, []);

  // FR-WEB-DND — cancel: abort the XHR, drop queued work, revoke the blob URL
  // and remove the card. Late responses hit patch() on a missing id and
  // no-op, so nothing resurrects the card.
  const remove = useCallback((localId: string) => {
    controllers.current.get(localId)?.abort();
    controllers.current.delete(localId);
    queueRef.current?.cancelQueued(localId);
    revoke(localId);
    setStaged((current) => current.filter((s) => s.localId !== localId));
  }, [revoke]);

  const uploadOne = useCallback(
    async (task: UploadTask) => {
      const localId = task.id;
      const file = task.file;
      if (file === null) return;
      const controller = new AbortController();
      controllers.current.set(localId, controller);
      const signal = controller.signal;

      const gone = () => !stagedRef.current.some((s) => s.localId === localId);
      const abortNext = () => new Promise<void>((resolve) => {
        const timer = setTimeout(resolve, 1500);
        signal.addEventListener('abort', () => { clearTimeout(timer); resolve(); }, { once: true });
        if (signal.aborted) { clearTimeout(timer); resolve(); }
      });

      // 'avatar' is absent by construction — tray entries come from kindFor(file)
      const kind = (stagedRef.current.find((s) => s.localId === localId)?.kind ?? kindFor(file)) as Exclude<AttachmentKind, 'avatar'>;

      const transport: UploadDriver = driverRef.current ?? {
        create: (input) => endpoints.createUpload(slug, input),
        complete: (attachmentId, parts) => endpoints.completeUpload(attachmentId, slug, parts),
        poll: (attachmentId) => endpoints.attachment(attachmentId, slug),
      };

      try {
        patch(localId, { status: 'creating' });
        const ticket = await transport.create({
          kind,
          filename: file.name,
          mime_type: file.type === '' ? 'application/octet-stream' : file.type,
          size_bytes: file.size,
        });
        if (gone()) return;
        patch(localId, { status: 'uploading', attachmentId: ticket.attachment_id });

        // FR-WEB-DND — real byte progress (XHR upload.onprogress); fetch cannot
        // report upload progress. Patches are throttled to ~120ms per card.
        const parts = await uploadTicket(ticket, file.size, async (url, headers, start, end) => putWithProgress(
          url,
          headers,
          file.slice(start, end),
          (loaded) => {
            const fraction = Math.min(1, (start + loaded) / Math.max(1, file.size));
            const now = Date.now();
            const last = lastProgressAt.current.get(localId) ?? 0;
            if (now - last >= 120 || fraction >= 1) {
              lastProgressAt.current.set(localId, now);
              patch(localId, { progress: fraction });
            }
          },
          signal,
        ));
        if (gone()) return;
        const { attachment } = await transport.complete(ticket.attachment_id, parts);

        if (attachment.status === 'ready') {
          patch(localId, { status: 'ready', progress: null });
          return;
        }

        // processing — poll until the worker flips it
        patch(localId, { status: 'processing', progress: null });
        const poll = transport.poll;
        if (poll === undefined) {
          // No read-back endpoint on this tier (the visitor has no session, so
          // API-063 is not reachable). The row is already attachable — the
          // transcript re-renders it ready on the next message fetch.
          return;
        }
        for (let i = 0; i < 10; i++) {
          await abortNext();
          if (gone() || signal.aborted) return;
          const { attachment: fresh } = await poll(ticket.attachment_id);
          if (fresh.status === 'ready') {
            patch(localId, { status: 'ready' });
            return;
          }
          if (fresh.status === 'failed') {
            patch(localId, { status: 'error', error: 'chat.attach.processFailed' });
            return;
          }
        }
        // still processing after ~15s — ready-enough to send (spinner keeps showing)
        patch(localId, { status: 'processing' });
      } catch (err) {
        if (gone()) return;
        // FR-WEB-DND — friendly message, never backend internals. A server
        // rejection of the file itself cannot be fixed by retrying.
        const map: Array<{ code: string; error: string; permanent: boolean }> = [
          { code: 'MEDIA_TYPE_BLOCKED', error: 'chat.attach.rejectType', permanent: true },
          { code: 'MEDIA_TOO_LARGE', error: 'chat.attach.rejectTooLarge', permanent: true },
        ];
        const mapped = err instanceof ApiError ? map.find((entry) => entry.code === err.code) : undefined;
        patch(localId, {
          status: 'error',
          progress: null,
          error: mapped?.error ?? 'chat.attach.uploadFailed',
          permanent: mapped?.permanent ?? false,
        });
      } finally {
        controllers.current.delete(localId);
      }
    },
    [slug, patch],
  );

  const uploadOneRef = useRef(uploadOne);
  uploadOneRef.current = uploadOne;
  const queueRef = useRef<ReturnType<typeof createUploadQueue<UploadTask>> | null>(null);
  if (queueRef.current === null) {
    queueRef.current = createUploadQueue<UploadTask>({ concurrency: UPLOAD_CONCURRENCY, run: (task) => uploadOneRef.current(task) });
  }

  const addFiles = useCallback(
    (files: FileList | File[], folders: string[] = []) => {
      const incoming = Array.from(files);
      // client-known rejects only: blocked extensions and folders. Size/type
      // limits the client cannot know come back as API 422s on the card.
      // DEC-072 — the public-chat driver widens the refusal to the markup family.
      const blockedList = driverRef.current === undefined ? BLOCKED : [...BLOCKED, ...PUBLIC_CHAT_BLOCKED];
      const blocked: StagedRejection[] = [];
      const acceptable: File[] = [];
      for (const file of incoming) {
        const extension = extensionOf(file.name);
        if (extension !== '' && blockedList.includes(extension)) blocked.push({ name: file.name, reason: 'type' });
        else acceptable.push(file);
      }
      for (const name of folders) blocked.push({ name, reason: 'folder' });

      const existing = stagedRef.current;
      const duplicates = findDuplicateIndices(acceptable, existing.map((s) => s.file ?? { name: s.filename, size: s.size, lastModified: 0, type: '' }));
      if (acceptable.length === 0 && blocked.length === 0) return;

      const entries: StagedUpload[] = acceptable.map((file, index) => ({
        localId: crypto.randomUUID(),
        filename: file.name,
        kind: kindFor(file),
        size: file.size,
        previewUrl: kindFor(file) === 'image' ? URL.createObjectURL(file) : null,
        status: 'queued',
        attachmentId: null,
        error: null,
        progress: null,
        durationMs: null,
        duplicate: duplicates.includes(index),
        permanent: false,
        file,
      }));
      setStaged((current) => [...current, ...entries]);
      if (blocked.length > 0) setRejections([...blocked]); // one summary per drop, newest wins
      queueRef.current?.push(...entries.map((entry) => ({ id: entry.localId, file: entry.file })));
      // FR-WEB-DND — video cards get poster + duration from metadata; a
      // preview failure leaves the icon card and never fails the upload.
      for (const entry of entries.filter((candidate) => candidate.kind === 'video')) {
        const localId = entry.localId;
        const file = entry.file;
        if (file === null) continue;
        void videoPreview(file).then((preview) => {
          patch(localId, {
            previewUrl: preview.poster,
            durationMs: preview.durationSeconds === null ? null : Math.round(preview.durationSeconds * 1000),
          });
        });
      }
      // newest item scrolls into view (the row is the scroll container)
      requestAnimationFrame(() => {
        document.querySelector('[data-testid="attach-tray-row"]')?.lastElementChild?.scrollIntoView({ block: 'nearest', inline: 'nearest' });
      });
    },
    [patch],
  );

  /** FR-WEB-DND — retry a failed upload. Hidden for permanent server rejections. */
  const retry = useCallback((localId: string) => {
    const entry = stagedRef.current.find((s) => s.localId === localId);
    if (entry === undefined || entry.status !== 'error' || entry.permanent || entry.file === null) return;
    patch(localId, { status: 'queued', error: null, progress: null });
    queueRef.current?.pushFront({ id: localId, file: entry.file });
  }, [patch]);

  const clear = useCallback((ids?: string[]) => {
    // NB: preview URLs are NOT revoked here — the optimistic message still
    // renders them until the server row confirms; they die with the document.
    // With ids only the sent entries leave; files dropped mid-submit survive.
    setStaged((current) => (ids === undefined ? [] : current.filter((s) => !ids.includes(s.localId))));
  }, []);

  /** Unmount / logout: cancel everything, revoke every URL, drop rejections. */
  const discard = useCallback(() => {
    for (const controller of controllers.current.values()) controller.abort();
    controllers.current.clear();
    queueRef.current?.cancelAllQueued();
    for (const entry of stagedRef.current) {
      if (entry.previewUrl !== null) URL.revokeObjectURL(entry.previewUrl);
    }
    setStaged([]);
    setRejections([]);
  }, []);

  const dismissRejections = useCallback(() => setRejections([]), []);

  /**
   * FR-WEB-DND — the ONE send-gate contract for every consumer (composer,
   * board, notes, public chat): send is allowed only when every staged file
   * has finished (ready, or processing past its poll window). queued /
   * creating / uploading / error all block — sending earlier would silently
   * drop those files at the consumer's attachment filter.
   */
  const sendable = useMemo(
    () => staged.every((s) => s.status === 'ready' || s.status === 'processing'),
    [staged],
  );

  return { staged, rejections, sendable, addFiles, remove, retry, clear, discard, dismissRejections };
}

export interface UploadTask extends QueueTask {
  file: File | null;
}
/**
 * Optimistic attachment for the composer preview — local blob URL until the
 * server row replaces it on confirm.
 */
export function optimisticAttachment(staged: StagedUpload): Attachment {
  return {
    id: staged.attachmentId ?? staged.localId,
    kind: staged.kind,
    status: staged.status === 'ready' ? 'ready' : 'processing',
    original_name: staged.filename,
    mime_type: staged.kind === 'image' ? 'image/*' : 'application/octet-stream',
    size_bytes: staged.size,
    width: null,
    height: null,
    duration_ms: null,
    urls: {
      original: staged.previewUrl,
      thumb_sm: staged.previewUrl,
      thumb_md: staged.previewUrl,
      poster: null,
    },
    urls_expire_at: new Date(Date.now() + 60 * 60_000).toISOString(),
  };
}

/**
 * FR-PROF-006 — one PUT with real byte progress. `fetch` cannot report upload
 * progress, so this is the XHR twin of the composer's fetch PUT above; the
 * ticket/multipart choreography stays in chat-core's uploadTicket.
 */
function putWithProgress(url: string, headers: Record<string, string>, body: Blob, onLoaded: (bytes: number) => void, signal?: AbortSignal): Promise<string | null> {
  return new Promise((resolve, reject) => {
    const xhr = new XMLHttpRequest();
    xhr.open('PUT', url);
    for (const [name, value] of Object.entries(headers)) xhr.setRequestHeader(name, value);
    xhr.upload.onprogress = (event) => onLoaded(event.loaded);
    xhr.onload = () => {
      if (xhr.status >= 200 && xhr.status < 300) { onLoaded(body.size); resolve(xhr.getResponseHeader('ETag')); }
      else reject(new AvatarUploadError('network'));
    };
    xhr.onerror = () => reject(new AvatarUploadError('network'));
    xhr.onabort = () => reject(new AvatarUploadError('aborted'));
    signal?.addEventListener('abort', () => xhr.abort(), { once: true });
    xhr.send(body);
  });
}

export class AvatarUploadError extends Error {
  constructor(readonly reason: 'network' | 'processing' | 'aborted') {
    super(reason);
    this.name = 'AvatarUploadError';
  }
}

/**
 * FR-PROF-006 / DEC-088 — upload a profile photo through the SAME API-060
 * ticket → PUT → complete flow as message attachments, as kind `avatar`.
 *
 * Unlike the composer (which may send a still-processing attachment), PATCH
 * /me only accepts a READY avatar, so this keeps polling until the worker has
 * made the thumbs, and says so if it never does. Resolves the attachment id.
 * `blob` is what is actually uploaded: the cropped webp for a still, the
 * untouched original for a GIF — the declared mime/size describe THAT blob.
 */
export async function uploadAvatar(
  slug: string,
  blob: Blob,
  filename: string,
  options: { onProgress?: (fraction: number) => void; signal?: AbortSignal; pollMs?: number; maxPolls?: number } = {},
): Promise<string> {
  const { onProgress, signal, pollMs = 1000, maxPolls = 30 } = options;
  const ticket = await endpoints.createUpload(slug, { kind: 'avatar', filename, mime_type: blob.type, size_bytes: blob.size });
  if (signal?.aborted) throw new AvatarUploadError('aborted');
  const total = Math.max(1, blob.size);
  const parts = await uploadTicket(ticket, blob.size, (url, headers, start, end) =>
    putWithProgress(url, headers, blob.slice(start, end, blob.type), (loaded) => onProgress?.(Math.min(1, (start + loaded) / total)), signal));
  const { attachment } = await endpoints.completeUpload(ticket.attachment_id, slug, parts);
  let status = attachment.status;
  for (let i = 0; status !== 'ready'; i++) {
    if (status === 'failed' || i >= maxPolls) throw new AvatarUploadError('processing');
    await new Promise((resolve) => setTimeout(resolve, pollMs));
    if (signal?.aborted) throw new AvatarUploadError('aborted');
    status = (await endpoints.attachment(ticket.attachment_id, slug)).attachment.status;
  }
  return ticket.attachment_id;
}
