import { describe, it, expect } from 'vitest';
import {
  TRANSLATION_KEY_PREFIX,
  TRANSLATION_LANGUAGES,
  translationKey,
  createTranslationCache,
  type TranslationStorage,
} from './translation-cache.js';

const storage = (): TranslationStorage & { map: Map<string, string> } => {
  const map = new Map<string, string>();
  return {
    map,
    get length() {
      return map.size;
    },
    key: (index: number) => [...map.keys()][index] ?? null,
    getItem: (key) => map.get(key) ?? null,
    setItem: (key, value) => void map.set(key, value),
    removeItem: (key) => void map.delete(key),
  };
};

const ids = { userId: 'u1', workspaceId: 'w1', roomId: 'r1', messageId: 'm1' };

describe('translationKey', () => {
  it('namespaces per account, workspace, room and message', () => {
    expect(translationKey('u1', 'w1', 'r1', 'm1')).toBe('banana:translation:v1:u1:w1:r1:m1');
    expect(translationKey('u2', 'w1', 'r1', 'm1')).not.toBe(translationKey('u1', 'w1', 'r1', 'm1'));
  });
});

describe('TRANSLATION_LANGUAGES', () => {
  it('pins Thai and English first, then the brief list', () => {
    expect(TRANSLATION_LANGUAGES.slice(0, 2).map((l) => l.code)).toEqual(['th', 'en']);
    expect(TRANSLATION_LANGUAGES.map((l) => l.code)).toEqual([
      'th', 'en', 'zh-CN', 'zh-TW', 'ja', 'ko', 'vi', 'lo', 'my', 'km', 'ms',
      'id', 'fil', 'hi', 'fr', 'de', 'es', 'pt', 'ru', 'ar', 'it', 'nl', 'tr', 'pl',
    ]);
  });
});

describe('createTranslationCache (FR-TR)', () => {
  it('round-trips a translation and keeps several languages per message', () => {
    const cache = createTranslationCache(storage());
    cache.saveTranslation({ ...ids, language: 'th', text: 'สวัสดี', sourceVersion: 0 });
    cache.saveTranslation({ ...ids, language: 'en', text: 'hello', sourceVersion: 0 });

    const record = cache.load(ids);
    expect(record?.translations.th?.text).toBe('สวัสดี');
    expect(record?.translations.en?.text).toBe('hello');
    expect(record?.targetLanguage).toBe('en');
    expect(record?.version).toBe(1);
    expect(record?.expanded).toBe(true);
  });

  it('hides cached text whose source version is stale (edit invalidation)', () => {
    const cache = createTranslationCache(storage());
    cache.saveTranslation({ ...ids, language: 'th', text: 'เก่า', sourceVersion: 0 });

    expect(cache.cachedText(ids, 'th', 0)?.text).toBe('เก่า');
    expect(cache.cachedText(ids, 'th', 1)).toBeNull();
  });

  it('restores collapsed state', () => {
    const cache = createTranslationCache(storage());
    cache.saveTranslation({ ...ids, language: 'th', text: 'สวัสดี', sourceVersion: 0 });
    cache.setExpanded(ids, false);

    expect(cache.load(ids)?.expanded).toBe(false);
  });

  it('survives a full storage by keeping translations in memory', () => {
    const failing = storage();
    failing.setItem = () => {
      throw new DOMException('quota', 'QuotaExceededError');
    };
    const cache = createTranslationCache(failing);
    cache.saveTranslation({ ...ids, language: 'th', text: 'ในหน่วยความจำ', sourceVersion: 0 });

    expect(cache.load(ids)?.translations.th?.text).toBe('ในหน่วยความจำ');
    expect(cache.cachedText(ids, 'th', 0)?.text).toBe('ในหน่วยความจำ');
  });

  it('returns null for corrupt or foreign records instead of throwing', () => {
    const store = storage();
    store.map.set(translationKey(ids.userId, ids.workspaceId, ids.roomId, ids.messageId), '{not json');
    const cache = createTranslationCache(store);

    expect(cache.load(ids)).toBeNull();
  });

  it('drops one message and a whole room without touching other rooms', () => {
    const cache = createTranslationCache(storage());
    cache.saveTranslation({ ...ids, language: 'th', text: 'a', sourceVersion: 0 });
    const other = { ...ids, roomId: 'r2' };
    cache.saveTranslation({ ...other, language: 'th', text: 'b', sourceVersion: 0 });

    cache.drop(ids);
    expect(cache.load(ids)).toBeNull();
    expect(cache.load(other)?.translations.th?.text).toBe('b');

    cache.dropRoom({ ...ids, roomId: 'r2' });
    expect(cache.load(other)).toBeNull();
  });

  it('clears every translation key on logout', () => {
    const store = storage();
    const cache = createTranslationCache(store);
    cache.saveTranslation({ ...ids, language: 'th', text: 'a', sourceVersion: 0 });
    cache.saveTranslation({ ...ids, roomId: 'r2', messageId: 'm2', language: 'en', text: 'b', sourceVersion: 3 });
    cache.rememberLastLanguage(ids.userId, 'th');
    store.map.set('orgchat.refresh', 'keep-me');

    cache.clearAll();

    expect([...store.map.keys()].filter((k) => k.startsWith(TRANSLATION_KEY_PREFIX))).toEqual([]);
    expect(cache.lastLanguage(ids.userId)).toBeNull();
    expect(store.map.get('orgchat.refresh')).toBe('keep-me');
  });

  it('remembers the last-used language per account', () => {
    const cache = createTranslationCache(storage());
    expect(cache.lastLanguage(ids.userId)).toBeNull();
    cache.rememberLastLanguage(ids.userId, 'ja');
    cache.rememberLastLanguage(ids.userId, 'fr');
    expect(cache.lastLanguage(ids.userId)).toBe('fr');
    expect(cache.lastLanguage('someone-else')).toBeNull();
  });

  it('degrades to a no-op cache when storage is unavailable', () => {
    const cache = createTranslationCache(null);
    cache.saveTranslation({ ...ids, language: 'th', text: 'x', sourceVersion: 0 });
    expect(cache.load(ids)?.translations.th?.text).toBe('x');
    expect(cache.cachedText(ids, 'th', 0)?.text).toBe('x');
    expect(cache.lastLanguage(ids.userId)).toBeNull();
  });
});
