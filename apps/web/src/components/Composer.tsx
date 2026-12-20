import { suspendPrivacyLock } from '../lib/privacy';
import { useEffect, useMemo, useRef, useState } from 'react';

const ENTER_SENDS_KEY = 'bc.composer.enterSends';

function readEnterSends(): boolean {
  try {
    return localStorage.getItem(ENTER_SENDS_KEY) !== 'false';
  } catch {
    return true;
  }
}
import type { ClipboardEvent, KeyboardEvent, MutableRefObject } from 'react';
import { TypingPublisher, pastedImageName, selectPastedImages } from '@banana-chat/chat-core';
import { endpoints } from '../lib/api';
import type { Message } from '@banana-chat/shared';
import { DEFAULT_SETTINGS } from '@banana-chat/shared';
import type { UserStub } from '@banana-chat/shared';
import { Avatar, Icon } from './Visual';
import { MediaViewer } from './MediaViewer';
import { sessionOutbox } from '../lib/outbox';
import { useChatText } from '../lib/use-chat-text';
import { useUploader, optimisticAttachment, type StagedRejection, type StagedUpload } from '../hooks/useUploader';
import { formatDuration } from '../lib/video-poster';
import { formatBytes } from '@banana-chat/chat-core';

interface ComposerProps {
  roomId: string;
  workspaceId: string;
  slug: string;
  senderId: string;
  /** room roster for @mention autocomplete (FR-MSG-008, TASK-WEB-006) */
  members?: UserStub[];
  reply?: Message | null;
  onReplyClear?: () => void;
  onQueued?: () => void;
  /** FR-WEB-DND — the chat surface hands dropped files to the composer's addFiles. */
  dropSinkRef?: MutableRefObject<((files: File[], folders: string[]) => void) | null>;
}

/** FR-WEB-DND — document card tint by extension family. */
const DOC_GROUPS: Array<{ group: string; extensions: string[] }> = [
  { group: 'pdf', extensions: ['pdf'] },
  { group: 'word', extensions: ['doc', 'docx', 'odt', 'rtf'] },
  { group: 'excel', extensions: ['xls', 'xlsx', 'ods', 'csv'] },
  { group: 'ppt', extensions: ['ppt', 'pptx', 'odp'] },
  { group: 'archive', extensions: ['zip', 'rar', '7z', 'tar', 'gz'] },
  { group: 'audio', extensions: ['mp3', 'm4a', 'wav', 'ogg', 'flac'] },
  { group: 'text', extensions: ['txt', 'md', 'log', 'json', 'xml'] },
];

function docGroup(filename: string): string {
  const extension = filename.split('.').pop()?.toLowerCase() ?? '';
  return DOC_GROUPS.find((entry) => entry.extensions.includes(extension))?.group ?? 'other';
}

const STATUS_KEY: Record<StagedUpload['status'], string> = {
  queued: 'chat.attach.status.queued',
  creating: 'chat.attach.status.creating',
  uploading: 'chat.attach.status.uploading',
  processing: 'chat.attach.status.processing',
  ready: 'chat.attach.status.ready',
  error: 'chat.attach.uploadFailed',
};

/** @token immediately before the caret (username charset per FR-MSG-008) */
const MENTION_AT_CARET = /(?:^|\s)@([a-zA-Z0-9_.]*)$/;

/** TASK-WEB-006 — Enter sends, Shift+Enter newlines, optimistic insert, one draft per room. */
export function Composer({ roomId, workspaceId, slug, senderId, members = [], reply, onReplyClear, onQueued, dropSinkRef }: ComposerProps) {
  const { text } = useChatText();
  const typing = useMemo(() => new TypingPublisher(value => {void endpoints.typing(roomId, slug, value).catch(() => undefined);}), [roomId, slug]);
  useEffect(() => () => typing.stop(), [typing]);
  useEffect(() => {if (reply) textareaRef.current?.focus();}, [reply]);
  const [body, setBody] = useState('');
  const submitting = useRef(false);
  const [sendError, setSendError] = useState<string | null>(null);
  const [mentionQuery, setMentionQuery] = useState<string | null>(null);
  const [mentionIndex, setMentionIndex] = useState(0);
  const textareaRef = useRef<HTMLTextAreaElement>(null);
  const fileInputRef = useRef<HTMLInputElement>(null);
  const draftKey = `orgchat.draft.${senderId}.${workspaceId}.${roomId}`;
  const maxLength = DEFAULT_SETTINGS['message.max_length'];
  const { staged, rejections, sendable, addFiles, remove, retry, clear, discard, dismissRejections } = useUploader(slug);
  const [waitHint, setWaitHint] = useState<'upload' | 'error' | null>(null);
  const uploadPending = staged.some((s) => s.status === 'queued' || s.status === 'creating' || s.status === 'uploading');
  const errorPending = staged.some((s) => s.status === 'error');
  // disarm the moment the blocker that armed it resolves — otherwise the
  // next unrelated upload would show a hint nobody asked for
  useEffect(() => {
    if (waitHint === 'upload' && !uploadPending) setWaitHint(null);
    if (waitHint === 'error' && !errorPending) setWaitHint(null);
  }, [waitHint, uploadPending, errorPending]);

  // FR-WEB-DND — the chat surface's drag engine hands files to this composer.
  // A drop during an in-flight submit belongs to the NEXT message, so send()
  // clears only the ids it actually sent (see below).
  useEffect(() => {
    if (dropSinkRef === undefined) return;
    dropSinkRef.current = (files, folders) => addFiles(files, folders);
    return () => { dropSinkRef.current = null; };
  }, [dropSinkRef, addFiles]);

  // Unmount (room switch, logout): cancel in-flight work and revoke blob
  // URLs. Only never-sent entries are staged here, so revocation is safe.
  useEffect(() => () => discard(), [discard]);

  const [previewing, setPreviewing] = useState<StagedUpload | null>(null);
  const trayRowRef = useRef<HTMLDivElement>(null);
  const lastStagedCount = useRef(0);
  // FR-WEB-DND — newest item scrolls into view, scoped to THIS tray (the hook
  // is shared by board/notes/public chat, whose containers are not this row).
  useEffect(() => {
    if (staged.length > lastStagedCount.current) {
      trayRowRef.current?.lastElementChild?.scrollIntoView({ block: 'nearest', inline: 'nearest' });
    }
    lastStagedCount.current = staged.length;
  }, [staged.length]);

  // FR-MEDIA-001 / DEC-099 — paste images from the clipboard. React's onPaste on the composer root
  // hears pastes that bubble up from the textarea and nothing else: no document listener, no
  // reaching into other fields. When the clipboard also carries real text (a spreadsheet, a Word
  // selection) the text wins and the browser pastes it as usual — see selectPastedImages.
  const onPaste = (event: ClipboardEvent<HTMLDivElement>) => {
    const data = event.clipboardData;
    const items = Array.from(data.items);
    const { fileIndices, intercept } = selectPastedImages({
      items: items.map((item) => ({ kind: item.kind, type: item.type })),
      plain: data.getData('text/plain'),
    });
    if (!intercept) return;

    // getAsFile() is only valid while the event is dispatching — read every file before anything else.
    const now = new Date();
    const taken = staged.map((s) => s.filename);
    const files: File[] = [];
    for (const index of fileIndices) {
      const file = items[index]?.getAsFile();
      if (file == null) continue;
      const name = pastedImageName({ name: file.name, mime: file.type, now, taken });
      taken.push(name);
      files.push(name === file.name ? file : new File([file], name, { type: file.type, lastModified: file.lastModified }));
    }
    if (files.length === 0) return;

    event.preventDefault();
    addFiles(files);
  };

  useEffect(() => {
    setBody(window.sessionStorage.getItem(draftKey) ?? '');
    textareaRef.current?.focus();
  }, [draftKey]);

  // TC-WEB-DND-051 — one send-gate for the button, Enter and send(): content
  // plus the hook's contract (every staged file ready/processing — see
  // useUploader.sendable). Sending earlier silently drops the unsettled files.
  const canSendNow = () => (body.trim() !== '' || staged.length > 0) && sendable && !submitting.current;
  const canSend = canSendNow();

  const send = async () => {
    if (!canSendNow()) return;
    const trimmed = body.trim() === '' ? null : body;
    const attachments = staged.filter(s => s.status === 'ready' || s.status === 'processing').map(s => ({
      local_path: '', attachment_id: s.attachmentId!, kind: s.kind,
      mime_type: 'application/octet-stream', original_name: s.filename, size_bytes: s.size,
    }));
    const sentIds = staged.filter(s => s.status === 'ready' || s.status === 'processing').map(s => s.localId);
    submitting.current = true;
    setSendError(null);
    try {
      const { outbox, ready } = sessionOutbox();
      await ready;
      await outbox.enqueue({ roomId, workspaceId: slug, body: trimmed, attachments, replyToMessageId: reply?.id });
      onQueued?.();
      typing.stop(); onReplyClear?.();
      setBody('');
      window.sessionStorage.removeItem(draftKey);
      // Clear only what was sent: a drop that lands mid-submit belongs to the next message.
      clear(sentIds);
    } catch (error) {
      setSendError(error instanceof Error ? error.message : 'Unable to queue message');
    } finally {
      submitting.current = false;
    }
  };

  const [enterSends, setEnterSends] = useState(readEnterSends);
  const toggleEnterSends = () => {
    const next = !enterSends;
    setEnterSends(next);
    try {
      localStorage.setItem(ENTER_SENDS_KEY, String(next));
    } catch {
      /* private mode: the choice lasts for this session only */
    }
  };

  const onKeyDown = (event: KeyboardEvent<HTMLTextAreaElement>) => {
    if (mentionQuery !== null && mentionMatches.length > 0) {
      if (event.key === 'ArrowDown') {
        event.preventDefault();
        setMentionIndex((i) => (i + 1) % mentionMatches.length);
        return;
      }
      if (event.key === 'ArrowUp') {
        event.preventDefault();
        setMentionIndex((i) => (i - 1 + mentionMatches.length) % mentionMatches.length);
        return;
      }
      if (event.key === 'Enter' || event.key === 'Tab') {
        event.preventDefault();
        applyMention(mentionMatches[mentionIndex]!);
        return;
      }
      if (event.key === 'Escape') {
        setMentionQuery(null);
        return;
      }
    }

    if (event.key !== 'Enter' || event.nativeEvent.isComposing) return;
    const sendsNow = enterSends ? !event.shiftKey : event.ctrlKey || event.metaKey;
    if (sendsNow) {
      event.preventDefault();
      if (!canSendNow()) {
        // TC-WEB-DND-051/053 — blocked by attachments: name the actual blocker
        // (in-flight vs failed) and never auto-send later.
        if (errorPending) setWaitHint('error');
        else if (uploadPending) setWaitHint('upload');
        return;
      }
      void send();
    }
  };

  // ---- @mention autocomplete (FR-MSG-008) ----

  const mentionMatches = useMemo(() => {
    if (mentionQuery === null || members.length === 0) {
      return [];
    }
    const q = mentionQuery.toLowerCase();
    return members
      .filter((m) => m.id !== senderId)
      .filter((m) => m.username.toLowerCase().startsWith(q) || m.username.toLowerCase().includes(q) || m.display_name.toLowerCase().includes(q))
      .slice(0, 8);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [mentionQuery, members, senderId]);

  useEffect(() => {
    setMentionIndex(0);
  }, [mentionQuery]);

  const applyMention = (user: UserStub) => {
    const textarea = textareaRef.current;
    if (textarea === null) return;
    const caret = textarea.selectionStart ?? body.length;
    const before = body.slice(0, caret);
    const after = body.slice(caret);
    const match = MENTION_AT_CARET.exec(before);
    if (match === null) return;
    const insertStart = caret - match[1].length; // keep the @, replace the partial username
    const next = `${body.slice(0, insertStart)}${user.username} ${after}`;
    setBody(next);
    setMentionQuery(null);
    requestAnimationFrame(() => {
      const pos = insertStart + user.username.length + 1;
      textarea.focus();
      textarea.setSelectionRange(pos, pos);
    });
  };

  const onBodyChange = (value: string) => {
    typing.update(value.trim() !== '');
    setBody(value.slice(0, maxLength));
    window.sessionStorage.setItem(draftKey, value.slice(0, maxLength));
    const textarea = textareaRef.current;
    const caret = textarea?.selectionStart ?? value.length;
    const match = MENTION_AT_CARET.exec(value.slice(0, caret));
    setMentionQuery(match !== null ? match[1] : null);
  };

  return (
    <div className="bc-composer relative" onPaste={onPaste}>
      {reply && <div className="bc-reply-compose"><span><strong>Reply to {reply.sender?.display_name ?? 'message'}</strong><small>{reply.body ?? reply.attachments[0]?.original_name}</small></span><button aria-label="Cancel reply" onClick={onReplyClear}>✕</button></div>}
      {sendError && <p role="alert" className="text-sm text-red-600">{sendError}</p>}
      {waitHint === 'upload' && uploadPending && <p className="bc-attach-wait-hint" role="status" data-testid="attach-wait-hint">{text('chat.dnd.waitUpload')}</p>}
      {waitHint === 'error' && errorPending && <p className="bc-attach-wait-hint" role="status" data-testid="attach-wait-hint">{text('chat.dnd.blockedError')}</p>}
      {staged.length > 0 && (
        <div className="bc-attach-tray" data-testid="composer-attachments" role="region" aria-label={text('chat.attach.tray')}>
          <div className="bc-attach-tray-head">
            <span className="bc-attach-tray-count" data-testid="attach-tray-count">
              {staged.length} · {formatBytes(staged.reduce((sum, s) => sum + s.size, 0))}
            </span>
            <span className="bc-attach-tray-space" />
            <button type="button" className="bc-attach-tray-add" data-testid="attach-add-more" aria-label={text('chat.attach.addMore')} title={text('chat.attach.addMore')} onClick={(event) => { suspendPrivacyLock(60_000, event); fileInputRef.current?.click(); }}>+</button>
            <button type="button" className="bc-attach-tray-clear" data-testid="attach-remove-all" onClick={() => { for (const entry of staged) remove(entry.localId); }}>{text('chat.attach.removeAll')}</button>
          </div>
          <div className="bc-attach-tray-row" data-testid="attach-tray-row" ref={trayRowRef}>
            {staged.map((s) => (
              <article
                key={s.localId}
                data-testid="composer-attachment"
                data-status={s.status}
                data-kind={s.kind}
                data-doc={s.kind === 'file' ? docGroup(s.filename) : undefined}
                data-duplicate={s.duplicate || undefined}
                className="bc-attach-card"
              >
                <div className="bc-attach-thumb">
                  {s.previewUrl !== null ? (
                    s.kind === 'image'
                      ? <button type="button" className="bc-attach-thumb-btn" aria-label={text('chat.attach.preview').replace('{name}', s.filename)} onClick={() => setPreviewing(s)}><img src={s.previewUrl} alt={s.filename} /></button>
                      : <span className="bc-attach-thumb-static"><img src={s.previewUrl} alt={s.filename} /><span className="bc-attach-play" aria-hidden="true">▶</span></span>
                  ) : (
                    <span className="bc-attach-thumb-static">
                      <span className="bc-attach-kind-icon" aria-hidden="true">{s.kind === 'video' ? '🎬' : s.kind === 'image' ? '🖼' : '📄'}</span>
                      {s.kind === 'video' && <span className="bc-attach-play" aria-hidden="true">▶</span>}
                    </span>
                  )}
                  <button
                    type="button"
                    className="bc-attach-remove"
                    data-testid="attach-remove"
                    aria-label={text('chat.attach.remove').replace('{name}', s.filename)}
                    onClick={() => { if (previewing?.localId === s.localId) setPreviewing(null); remove(s.localId); }}
                  >×</button>
                </div>
                <div className="bc-attach-meta">
                  <span className="truncate" title={s.filename}>{s.filename}</span>
                  <span className="bc-attach-size">
                    {formatBytes(s.size)}
                    {s.durationMs !== null && <span> · {formatDuration(s.durationMs / 1000)}</span>}
                  </span>
                  {(s.status === 'uploading' || s.status === 'queued' || s.status === 'creating' || s.status === 'processing') && (
                    <div
                      className={`bc-attach-progress${s.status === 'uploading' && s.progress !== null ? '' : ' is-indeterminate'}`}
                      role="progressbar"
                      aria-valuemin={0}
                      aria-valuemax={100}
                      aria-valuenow={s.status === 'uploading' && s.progress !== null ? Math.round(s.progress * 100) : undefined}
                      data-testid="attach-progress"
                    >
                      <div className="bc-attach-progress-fill" style={s.status === 'uploading' && s.progress !== null ? { width: `${Math.round(s.progress * 100)}%` } : undefined} />
                    </div>
                  )}
                  <span className="bc-attach-status" data-testid="attach-status">
                    {s.status === 'error' ? text(s.error ?? 'chat.attach.uploadFailed') : text(STATUS_KEY[s.status])}
                  </span>
                  {s.duplicate && <span className="bc-attach-duplicate">{text('chat.attach.duplicate')}</span>}
                  {s.status === 'error' && !s.permanent && (
                    <button type="button" className="bc-attach-retry" data-testid="attach-retry" aria-label={text('chat.attach.retry').replace('{name}', s.filename)} onClick={() => retry(s.localId)}>{text('chat.retry')}</button>
                  )}
                </div>
              </article>
            ))}
          </div>
          <p className="bc-visually-hidden" aria-live="polite" data-testid="attach-live">
            {`${staged.length} · ${staged.filter((s) => s.status === 'ready').length} ${text('chat.attach.status.ready')}`}
          </p>
        </div>
      )}
      {rejections.length > 0 && (
        <div className="bc-attach-rejects" data-testid="attach-reject-summary">
          <span role="alert">{text('chat.attach.rejectTitle').replace('{count}', String(rejections.length))}</span>
          <ul>
            {rejections.map((rejection: StagedRejection, index) => (
              <li key={`${rejection.name}:${index}`}>{text(rejection.reason === 'folder' ? 'chat.attach.rejectFolder' : 'chat.attach.rejectType').replace('{name}', rejection.name)}</li>
            ))}
          </ul>
          <button type="button" aria-label={text('chat.attach.rejectDismiss')} data-testid="attach-reject-dismiss" onClick={dismissRejections}>×</button>
        </div>
      )}
      {previewing !== null && <MediaViewer attachment={optimisticAttachment(previewing)} onClose={() => setPreviewing(null)} />}
      <div className="bc-compose-box flex items-end gap-2">
        <input
          ref={fileInputRef}
          type="file"
          multiple
          className="hidden"
          onChange={(e) => {
            if (e.target.files !== null) addFiles(e.target.files);
            e.target.value = '';
          }}
        />
        <button
          onClick={(event) => { suspendPrivacyLock(60_000, event); fileInputRef.current?.click(); }}
          aria-label={text('chat.attach.hint')}
          title={text('chat.attach.hint')}
          data-testid="attach-button"
          className="rounded-xl border border-slate-300 px-3 py-2 text-sm text-slate-600 hover:bg-slate-100"
        >
          <Icon name="paperclip" />
        </button>
        <textarea
          ref={textareaRef}
          value={body}
          onChange={(e) => onBodyChange(e.target.value)}
          onKeyDown={onKeyDown}
          data-testid="composer-input"
          rows={Math.min(5, body.split('\n').length)}
          aria-label={text('chat.message')} placeholder={text('chat.message')}
          className="flex-1 resize-none rounded-xl border border-slate-300 px-3 py-2 text-sm focus:border-yellow-400 focus:outline-none"
        />
        <button
          type="button"
          className="bc-enter-toggle"
          onClick={toggleEnterSends}
          aria-pressed={enterSends}
          aria-label={text('chat.enterSends')}
          title={text(enterSends ? 'chat.enterSendsOn' : 'chat.enterSendsOff')}
          data-testid="enter-sends-toggle"
        >
          <Icon name="keyboard" size={17} />
        </button>
        <button
          onClick={() => void send()}
          disabled={!canSend}
          aria-label={text('chat.send')}
          data-testid="send-button"
          className="rounded-xl bg-yellow-400 px-4 py-2 text-sm font-semibold text-slate-900 hover:bg-yellow-300 disabled:opacity-50"
        >
          <span>Send</span><Icon name="send" size={17} />
        </button>
      </div>
      <div className="bc-compose-hint"><span>Make room for a good conversation.</span><span>{enterSends ? <><kbd>Enter</kbd> to send · <kbd>Shift + Enter</kbd> for a new line</> : <><kbd>Enter</kbd> for a new line · <kbd>Ctrl/⌘ + Enter</kbd> to send</>}</span></div>
      {mentionQuery !== null && mentionMatches.length > 0 && (
        <div
          className="absolute bottom-full left-12 mb-1 w-64 overflow-hidden rounded-xl border border-slate-200 bg-white shadow-lg"
          data-testid="mention-popup"
        >
          {mentionMatches.map((m, i) => (
            <button
              key={m.id}
              type="button"
              onMouseDown={(e) => {
                e.preventDefault(); // keep textarea focus/caret
                applyMention(m);
              }}
              className={`flex w-full items-center gap-2 px-3 py-1.5 text-left text-sm ${i === mentionIndex ? 'bg-yellow-100' : 'hover:bg-slate-50'}`}
              data-testid="mention-option"
            >
              <Avatar name={m.display_name} avatar={m.avatar} className="bc-mention-avatar" />
              <span className="font-medium">@{m.username}</span>
              <span className="ml-2 text-xs text-slate-400">{m.display_name}</span>
            </button>
          ))}
        </div>
      )}
      {body.length > maxLength - 200 && (
        <p className="mt-1 text-right text-xs text-slate-400">{body.length}/{maxLength}</p>
      )}
    </div>
  );
}
