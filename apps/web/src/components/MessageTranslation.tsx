import { useEffect, useRef, useState } from 'react';
import { createPortal } from 'react-dom';
import { useChatText } from '../lib/use-chat-text';
import { endpoints } from '../lib/api';
import { useSession } from '../state/session';
import { translationCache } from '../lib/translation-cache';
import { TRANSLATION_LANGUAGES } from '@banana-chat/chat-core';
import { Icon } from './Visual';
import { ApiError } from '@banana-chat/api-client';
import type { Message } from '@banana-chat/shared';

/**
 * FR-TR / DEC-110 — the in-bubble translation section. One state machine per
 * bubble: hidden → loading → ready|error, cache first, server second. The
 * text belongs to the viewer alone — nothing here broadcasts or persists a
 * message row.
 */
type TranslationState =
  | { status: 'hidden' }
  | { status: 'loading'; language: string }
  | { status: 'ready'; language: string; text: string }
  | { status: 'error'; language: string; quota: boolean };

export function translationLanguageLabel(code: string): string {
  return TRANSLATION_LANGUAGES.find((entry) => entry.code === code)?.label ?? code;
}

export function MessageTranslation({ message, onClose }: { message: Message; onClose: () => void }) {
  const { text, locale } = useChatText();
  const { me, currentWorkspace } = useSession();
  const [state, setState] = useState<TranslationState>({ status: 'hidden' });
  const [pickerOpen, setPickerOpen] = useState(false);
  const [query, setQuery] = useState('');
  const [copied, setCopied] = useState(false);
  const seqRef = useRef(0);
  const openedRef = useRef(false);
  const pillRef = useRef<HTMLButtonElement>(null);
  const pickerRef = useRef<HTMLDialogElement>(null);
  const slug = currentWorkspace?.workspace.slug;

  // me is always signed-in while a bubble renders; the cache scope is the
  // brief's key shape and never crosses accounts (namespaced by userId).
  const scope = {
    userId: me?.id ?? '',
    workspaceId: message.workspace_id,
    roomId: message.room_id,
    messageId: message.id,
  };

  const defaultLanguage = (): string => {
    const remembered = me !== null ? translationCache.lastLanguage(me.id) : null;
    if (remembered !== null) return remembered;
    return TRANSLATION_LANGUAGES.some((entry) => entry.code === locale) ? locale : 'th';
  };

  const show = (language: string) => {
    const cached = translationCache.cachedText(scope, language, message.edit_count);
    if (cached !== null) {
      translationCache.setExpanded(scope, true);
      setState({ status: 'ready', language, text: cached.text });
      return;
    }
    void request(language);
  };

  const request = async (language: string) => {
    const seq = ++seqRef.current;
    setState({ status: 'loading', language });
    try {
      if (slug === undefined || me === null) throw new Error('no session');
      const res = await endpoints.translateMessage(message.room_id, slug, message.id, language);
      if (seq !== seqRef.current) return; // a newer choice superseded this one
      translationCache.saveTranslation({ ...scope, language, text: res.translated_text, sourceVersion: message.edit_count });
      translationCache.rememberLastLanguage(me.id, language);
      setState({ status: 'ready', language, text: res.translated_text });
    } catch (e) {
      if (seq !== seqRef.current) return;
      setState({ status: 'error', language, quota: e instanceof ApiError && e.code === 'AI_QUOTA_EXCEEDED' });
    }
  };

  useEffect(() => {
    // StrictMode double-runs mount effects in dev; one open per mount
    if (openedRef.current) return;
    openedRef.current = true;
    show(defaultLanguage());
    // eslint-disable-next-line react-hooks/exhaustive-deps -- mount-only: menu click or cache restore
  }, []);

  useEffect(() => {
    if (!pickerOpen) return;
    const dialog = pickerRef.current;
    const rect = pillRef.current?.getBoundingClientRect();
    if (dialog !== null && rect !== undefined) {
      dialog.style.setProperty('--picker-left', `${Math.max(12, Math.min(rect.left, window.innerWidth - 312))}px`);
      dialog.style.setProperty('--picker-top', `${Math.max(12, Math.min(rect.bottom + 6, window.innerHeight - 380))}px`);
    }
    dialog?.showModal();
    return () => { if (dialog?.open) dialog.close(); };
  }, [pickerOpen]);

  const copy = async () => {
    if (state.status !== 'ready') return;
    try {
      await navigator.clipboard.writeText(state.text);
      setCopied(true);
      window.setTimeout(() => setCopied(false), 1500);
    } catch {
      // clipboard blocked (permissions/insecure context) — nothing to recover
    }
  };

  const hide = () => {
    translationCache.setExpanded(scope, false);
    onClose();
  };

  const currentLanguage = state.status === 'hidden' ? null : state.language;

  return (
    <div className="bc-translation" data-testid="translation-section">
      <div className="bc-translation-header">
        <span aria-hidden="true">文</span>
        <span>{text('translation.into')}</span>
        <button
          ref={pillRef}
          type="button"
          className="bc-translation-pill"
          data-testid="translation-language-pill"
          aria-haspopup="dialog"
          aria-expanded={pickerOpen}
          onClick={() => { setQuery(''); setPickerOpen(true); }}
        >
          {currentLanguage !== null && translationLanguageLabel(currentLanguage)}
          <Icon name="down" size={13} />
        </button>
        <span className="bc-translation-header-space" />
        {state.status === 'ready' && (
          <button type="button" className="bc-translation-control" data-testid="translation-copy" aria-label={text('translation.copy')} onClick={() => void copy()}>
            <Icon name="copy" size={14} />
          </button>
        )}
        <button type="button" className="bc-translation-control" data-testid="translation-close" aria-label={text('translation.close')} onClick={hide}>
          <Icon name="close" size={14} />
        </button>
        {copied && <span className="bc-translation-copied" role="status">{text('translation.copied')}</span>}
      </div>
      {state.status === 'loading' && <div className="bc-tr-skeleton" role="status" aria-label={text('translation.loading')} data-testid="translation-loading"><span /><span /><span /></div>}
      {state.status === 'error' && (
        <div className="bc-tr-error" data-testid="translation-error">
          <p role="alert">{state.quota ? text('translation.quota') : text('translation.failed')}</p>
          <button type="button" data-testid="translation-retry" onClick={() => void request(state.language)}>{text('translation.retry')}</button>
        </div>
      )}
      {state.status === 'ready' && <div className="bc-translation-text" data-testid="translation-text">{state.text}</div>}
      {pickerOpen && createPortal(
        <dialog
          ref={pickerRef}
          className="bc-lang-picker"
          data-testid="translation-picker"
          aria-label={text('translation.into')}
          onCancel={() => setPickerOpen(false)}
          onClick={(event) => { if (event.target === event.currentTarget) setPickerOpen(false); }}
        >
          <div className="bc-lang-search">
            <Icon name="search" size={15} />
            <input autoFocus value={query} onChange={(event) => setQuery(event.target.value)} placeholder={text('translation.search')} aria-label={text('translation.search')} />
          </div>
          <ul role="listbox" aria-label={text('translation.into')}>
            {TRANSLATION_LANGUAGES
              .filter((entry) => query === '' || entry.label.toLowerCase().includes(query.toLowerCase()) || entry.code.toLowerCase().includes(query.toLowerCase()))
              .map((entry) => (
                <li key={entry.code}>
                  <button
                    type="button"
                    role="option"
                    aria-selected={entry.code === currentLanguage}
                    data-testid={`translation-lang-${entry.code}`}
                    onClick={() => { setPickerOpen(false); show(entry.code); }}
                  >
                    <span className="bc-lang-label">{entry.label}</span>
                    <span className="bc-lang-code">{entry.code}</span>
                    {entry.code === currentLanguage && <Icon name="check" size={15} />}
                  </button>
                </li>
              ))}
          </ul>
        </dialog>, document.body)}
    </div>
  );
}
