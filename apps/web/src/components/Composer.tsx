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
import type { ClipboardEvent, KeyboardEvent } from 'react';
import { TypingPublisher, pastedImageName, selectPastedImages } from '@banana-chat/chat-core';
import { endpoints } from '../lib/api';
import type { Message } from '@banana-chat/shared';
import { DEFAULT_SETTINGS } from '@banana-chat/shared';
import type { UserStub } from '@banana-chat/shared';
import { Avatar, Icon } from './Visual';
import { sessionOutbox } from '../lib/outbox';
import { useChatText } from '../lib/use-chat-text';
import { useUploader } from '../hooks/useUploader';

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
}

const STATUS_LABEL: Record<string, string> = {
  creating: 'เตรียมอัปโหลด…',
  uploading: 'กำลังอัปโหลด…',
  processing: 'กำลังประมวลผล…',
};

/** @token immediately before the caret (username charset per FR-MSG-008) */
const MENTION_AT_CARET = /(?:^|\s)@([a-zA-Z0-9_.]*)$/;

/** TASK-WEB-006 — Enter sends, Shift+Enter newlines, optimistic insert, one draft per room. */
export function Composer({ roomId, workspaceId, slug, senderId, members = [], reply, onReplyClear, onQueued }: ComposerProps) {
  const { text } = useChatText();
  const typing = useMemo(() => new TypingPublisher(value => {void endpoints.typing(roomId, slug, value).catch(() => undefined);}), [roomId, slug]);
  useEffect(() => () => typing.stop(), [typing]);
  useEffect(() => {if (reply) textareaRef.current?.focus();}, [reply]);
  const [body, setBody] = useState('');
  const submitting = useRef(false);
  const [sendError, setSendError] = useState<string | null>(null);
  const [waitHint, setWaitHint] = useState(false);
  const [mentionQuery, setMentionQuery] = useState<string | null>(null);
  const [mentionIndex, setMentionIndex] = useState(0);
  const textareaRef = useRef<HTMLTextAreaElement>(null);
  const fileInputRef = useRef<HTMLInputElement>(null);
  const draftKey = `orgchat.draft.${senderId}.${workspaceId}.${roomId}`;
  const maxLength = DEFAULT_SETTINGS['message.max_length'];
  const { staged, addFiles, remove, clear } = useUploader(slug);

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

  // TC-WEB-DND-051 — one condition gates the send button, Enter and send():
  // a message goes out only when it has content AND every staged attachment
  // has finished (ready, or processing past the poll window). Sending with
  // queued/uploading/failed attachments would silently drop them at the
  // filter below — partial attachment loss.
  const canSendNow = () =>
    (body.trim() !== '' || staged.length > 0)
    && staged.every((s) => s.status === 'ready' || s.status === 'processing')
    && !submitting.current;
  const canSend = canSendNow();

  const send = async () => {
    if (!canSendNow()) return;
    const trimmed = body.trim() === '' ? null : body;
    const attachments = staged.filter(s => s.status === 'ready' || s.status === 'processing').map(s => ({
      local_path: '', attachment_id: s.attachmentId!, kind: s.kind,
      mime_type: 'application/octet-stream', original_name: s.filename, size_bytes: s.size,
    }));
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
      clear();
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
        // TC-WEB-DND-051 — blocked by an in-flight upload: show the hint and
        // stop. The message is never sent automatically later.
        if (staged.some((s) => s.status !== 'ready' && s.status !== 'processing')) setWaitHint(true);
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
      {waitHint && staged.some((s) => s.status !== 'ready' && s.status !== 'processing') && <p className="bc-attach-wait-hint" role="status" data-testid="attach-wait-hint">{text('chat.dnd.waitUpload')}</p>}
      {staged.length > 0 && (
        <div className="mb-2 flex flex-wrap gap-2" data-testid="composer-attachments">
          {staged.map((s) => (
            <div
              key={s.localId}
              data-testid="composer-attachment"
              data-status={s.status}
              className="relative flex items-center gap-2 rounded-lg border border-slate-200 bg-slate-50 px-2 py-1 text-xs"
            >
              {s.previewUrl !== null ? (
                <img src={s.previewUrl} alt={s.filename} className="h-10 w-10 rounded object-cover" />
              ) : (
                <span className="text-lg">{s.kind === 'video' ? '🎬' : '📎'}</span>
              )}
              <span className="max-w-40 truncate" title={s.filename}>
                {s.filename}
                <span className="block text-[10px] text-slate-400">
                  {s.status === 'error' ? s.error : s.status === 'ready' ? 'พร้อมส่ง' : STATUS_LABEL[s.status]}
                </span>
              </span>
              <button
                onClick={() => remove(s.localId)}
                aria-label={`remove ${s.filename}`}
                className="ml-1 rounded-full px-1 text-slate-400 hover:bg-slate-200 hover:text-slate-600"
              >
                ×
              </button>
            </div>
          ))}
        </div>
      )}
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
          aria-label="attach files"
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
