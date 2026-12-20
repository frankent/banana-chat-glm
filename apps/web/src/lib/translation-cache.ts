import { createTranslationCache } from '@banana-chat/chat-core';

/**
 * FR-TR / DEC-110 — web binding for the translation cache. localStorage is
 * the store the brief names; the cache itself degrades to memory when the
 * quota is full (or storage is blocked), so nothing here can break chat.
 */
export const translationCache = createTranslationCache(
  typeof window !== 'undefined' ? window.localStorage : null,
);
