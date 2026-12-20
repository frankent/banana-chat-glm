/**
 * FR-TR / DEC-110 — the viewer's translation cache. One localStorage record
 * per (user, workspace, room, message): several languages may be cached at
 * once, the chosen language and expand/collapse state ride along, and
 * `sourceVersion` (the message's edit_count) invalidates stale entries after
 * an edit. Keys are namespaced by userId so an account switch can never
 * surface another account's cache; logout clears every key under the prefix
 * on all paths. A full storage degrades to an in-memory map for the session.
 */

export interface TranslationEntry {
  text: string;
  translatedAt: string;
}

export interface TranslationRecord {
  version: 1;
  messageId: string;
  targetLanguage: string;
  sourceVersion: number;
  expanded: boolean;
  translations: Record<string, TranslationEntry>;
}

export const TRANSLATION_KEY_PREFIX = 'banana:translation:v1';

export function translationKey(userId: string, workspaceId: string, roomId: string, messageId: string): string {
  return `${TRANSLATION_KEY_PREFIX}:${userId}:${workspaceId}:${roomId}:${messageId}`;
}

function lastLanguageKey(userId: string): string {
  return `${TRANSLATION_KEY_PREFIX}:last-lang:${userId}`;
}

/** The picker list: Thai and English pinned first, then the brief's order. */
export const TRANSLATION_LANGUAGES: Array<{ code: string; label: string }> = [
  { code: 'th', label: 'ไทย' },
  { code: 'en', label: 'English' },
  { code: 'zh-CN', label: '简体中文' },
  { code: 'zh-TW', label: '繁體中文' },
  { code: 'ja', label: '日本語' },
  { code: 'ko', label: '한국어' },
  { code: 'vi', label: 'Tiếng Việt' },
  { code: 'lo', label: 'ລາວ' },
  { code: 'my', label: 'ဗမာ' },
  { code: 'km', label: 'ខ្មែរ' },
  { code: 'ms', label: 'Bahasa Melayu' },
  { code: 'id', label: 'Bahasa Indonesia' },
  { code: 'fil', label: 'Filipino' },
  { code: 'hi', label: 'हिन्दी' },
  { code: 'fr', label: 'Français' },
  { code: 'de', label: 'Deutsch' },
  { code: 'es', label: 'Español' },
  { code: 'pt', label: 'Português' },
  { code: 'ru', label: 'Русский' },
  { code: 'ar', label: 'العربية' },
  { code: 'it', label: 'Italiano' },
  { code: 'nl', label: 'Nederlands' },
  { code: 'tr', label: 'Türkçe' },
  { code: 'pl', label: 'Polski' },
];

/** Duck-typed so callers hand in window.localStorage (or nothing at all). */
export interface TranslationStorage {
  getItem(key: string): string | null;
  setItem(key: string, value: string): void;
  removeItem(key: string): void;
  readonly length: number;
  key(index: number): string | null;
}

export interface TranslationScope {
  userId: string;
  workspaceId: string;
  roomId: string;
  messageId: string;
}

export interface TranslationCache {
  load(scope: TranslationScope): TranslationRecord | null;
  /** Cached text for a language, or null when missing, stale (edited) or collapsed-state unknown. */
  cachedText(scope: TranslationScope, language: string, sourceVersion: number): TranslationEntry | null;
  saveTranslation(scope: TranslationScope & { language: string; text: string; sourceVersion: number }): void;
  setExpanded(scope: TranslationScope, expanded: boolean): void;
  setTargetLanguage(scope: TranslationScope, language: string): void;
  drop(scope: TranslationScope): void;
  /** Room removal / eviction drops that room's keys for this account. */
  dropRoom(scope: Omit<TranslationScope, 'messageId'>): void;
  /** Logout: every translation key for this browser profile, on all paths. */
  clearAll(): void;
  lastLanguage(userId: string): string | null;
  rememberLastLanguage(userId: string, language: string): void;
}

export function createTranslationCache(storage: TranslationStorage | null): TranslationCache {
  // Session fallback when storage is full or unavailable: reads check it first,
  // so a degraded write is still readable for the lifetime of the page.
  const memory = new Map<string, string>();

  const write = (key: string, value: string): void => {
    memory.set(key, value);
    if (storage !== null) {
      try {
        storage.setItem(key, value);
      } catch {
        // full or blocked storage — the memory copy keeps the session working
      }
    }
  };

  const readRaw = (key: string): string | null => {
    if (storage !== null) {
      try {
        const stored = storage.getItem(key);
        if (stored !== null) return stored;
      } catch {
        // reading can throw in some privacy modes; fall through to memory
      }
    }
    return memory.get(key) ?? null;
  };

  const drop = (scope: TranslationScope): void => {
    const key = translationKey(scope.userId, scope.workspaceId, scope.roomId, scope.messageId);
    memory.delete(key);
    if (storage !== null) {
      try {
        storage.removeItem(key);
      } catch {
        // already unusable storage; memory is the source now
      }
    }
  };

  const read = (scope: TranslationScope): TranslationRecord | null => {
    const raw = readRaw(translationKey(scope.userId, scope.workspaceId, scope.roomId, scope.messageId));
    if (raw === null) return null;
    let parsed: unknown;
    try {
      parsed = JSON.parse(raw);
    } catch {
      drop(scope);
      return null;
    }
    if (typeof parsed !== 'object' || parsed === null) return null;
    const record = parsed as Partial<TranslationRecord>;
    if (record.version !== 1 || record.messageId !== scope.messageId || typeof record.translations !== 'object' || record.translations === null) {
      drop(scope);
      return null;
    }
    return {
      version: 1,
      messageId: scope.messageId,
      targetLanguage: typeof record.targetLanguage === 'string' ? record.targetLanguage : 'th',
      sourceVersion: typeof record.sourceVersion === 'number' ? record.sourceVersion : 0,
      expanded: record.expanded !== false,
      translations: record.translations,
    };
  };

  const update = (scope: TranslationScope, mutate: (record: TranslationRecord) => TranslationRecord): void => {
    const current = read(scope) ?? {
      version: 1,
      messageId: scope.messageId,
      targetLanguage: 'th',
      sourceVersion: 0,
      expanded: true,
      translations: {},
    };
    const next = mutate(current);
    write(translationKey(scope.userId, scope.workspaceId, scope.roomId, scope.messageId), JSON.stringify(next));
  };

  return {
    load: (scope) => read(scope),

    cachedText(scope, language, sourceVersion) {
      const record = read(scope);
      const entry = record?.translations[language];
      if (record === null || entry === undefined || typeof entry.text !== 'string') return null;
      // An edited message invalidates every cached language for it
      return record.sourceVersion === sourceVersion ? entry : null;
    },

    saveTranslation({ language, text, sourceVersion, ...scope }) {
      update(scope, (record) => ({
        ...record,
        targetLanguage: language,
        sourceVersion,
        expanded: true,
        translations: { ...record.translations, [language]: { text, translatedAt: new Date().toISOString() } },
      }));
    },

    setExpanded(scope, expanded) {
      update(scope, (record) => ({ ...record, expanded }));
    },

    setTargetLanguage(scope, language) {
      update(scope, (record) => ({ ...record, targetLanguage: language }));
    },

    drop,

    dropRoom({ userId, workspaceId, roomId }) {
      const prefix = `${TRANSLATION_KEY_PREFIX}:${userId}:${workspaceId}:${roomId}:`;
      for (const key of [...memory.keys()]) {
        if (key.startsWith(prefix)) memory.delete(key);
      }
      if (storage === null) return;
      try {
        for (let i = storage.length ?? 0; i >= 0; i--) {
          const key = storage.key?.(i);
          if (typeof key === 'string' && key.startsWith(prefix)) storage.removeItem(key);
        }
      } catch {
        // a blocked store loses only its cached translations, nothing else
      }
    },

    clearAll() {
      memory.clear();
      if (storage === null) return;
      try {
        const keys: string[] = [];
        const length = storage.length ?? 0;
        for (let i = 0; i < length; i++) {
          const key = storage.key?.(i);
          if (typeof key === 'string' && key.startsWith(TRANSLATION_KEY_PREFIX)) keys.push(key);
        }
        for (const key of keys) storage.removeItem(key);
      } catch {
        // same degradation as writes
      }
    },

    lastLanguage(userId) {
      const value = readRaw(lastLanguageKey(userId));
      return value !== null && TRANSLATION_LANGUAGES.some((l) => l.code === value) ? value : null;
    },

    rememberLastLanguage(userId, language) {
      write(lastLanguageKey(userId), language);
    },
  };
}
