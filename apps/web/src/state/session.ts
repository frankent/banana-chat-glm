import { applyPrivacySettings, clearPrivacySession, privacySettingsVersion, resetPrivacySettingsRequests } from '../lib/privacy';
import { create } from 'zustand';
import type { UserStub, WorkspaceSummary } from '@banana-chat/shared';
import type { LoginResponse } from '@banana-chat/api-client';
import { endpoints, tokenManager } from '../lib/api';
import { clearAllCaches } from '../lib/cache';
import { resetSessionResources } from '../lib/session-resources';
import { translationCache } from '../lib/translation-cache';

export interface Me extends UserStub {
  locale: string;
  must_change_password?: boolean;
  /**
   * UserResource has always sent this; it was simply never typed, so no screen
   * could branch on it. FR-AI-001 needs it to tell an admin who can fix an
   * unconfigured AI provider from a member who can only go ask one. Workspace
   * role is not a substitute — system admin is instance-wide.
   */
  is_system_admin?: boolean;
}

interface SessionState {
  status: 'loading' | 'anonymous' | 'authenticated';
  me: Me | null;
  workspaces: WorkspaceSummary[];
  currentWorkspace: WorkspaceSummary | null;
  bootstrap: () => Promise<void>;
  login: (username: string, password: string) => Promise<'ok' | 'must_change_password'>;
  /** FR-AUTH-008 — install an already-authenticated response (join-via-invite) without a separate login call. */
  installSession: (res: LoginResponse) => 'ok' | 'must_change_password';
  logout: () => Promise<void>;
  switchWorkspace: (slug: string) => void;
  /**
   * FR-WS-004 — fold a fresh /me/workspaces list in. currentWorkspace is
   * re-pointed by id and keeps its OLD object identity when nothing visible
   * changed, because Echo effects depend on it and must not resubscribe.
   */
  applyWorkspaces: (list: WorkspaceSummary[]) => void;
  /**
   * FR-PROF-006 — fold a fresh server user (PATCH /me response, or /me after
   * EVT-086 from another tab) into the session. Ignored when it is not the
   * signed-in user (a response that raced a logout/login).
   */
  applyMe: (user: Partial<Me> & { id: string }) => void;
}

let sessionEpoch = 0;
const LAST_WS_KEY = 'orgchat.lastWorkspace';

export const useSession = create<SessionState>((set, get) => ({
  status: tokenManager.isLoggedIn() ? 'loading' : 'anonymous',
  me: null,
  workspaces: [],
  currentWorkspace: null,

  async bootstrap() {
    const version = privacySettingsVersion();
    const epoch = sessionEpoch;
    if (!tokenManager.isLoggedIn()) {
      clearPrivacySession();
      set({ status: 'anonymous', me: null, workspaces: [], currentWorkspace: null });
      return;
    }
    try {
      const [meRes, workspaces] = await Promise.all([endpoints.me(), endpoints.myWorkspaces()]);
      if (epoch !== sessionEpoch) return;
      applyPrivacySettings(meRes.settings.notification?.privacy_mode ?? false, version);
      const me = meRes.user as Me;
      const lastSlug = window.localStorage.getItem(LAST_WS_KEY);
      const current = workspaces.find((w) => w.workspace.slug === lastSlug) ?? workspaces[0] ?? null;
      set({ status: 'authenticated', me, workspaces, currentWorkspace: current });
    } catch {
      if (epoch !== sessionEpoch) return;
      set({ status: 'anonymous', me: null, workspaces: [], currentWorkspace: null });
    }
  },

  async login(username, password) {
    sessionEpoch++;
    resetPrivacySettingsRequests();
    clearPrivacySession();
    tokenManager.clear();
    await resetSessionResources();
    const res = await endpoints.login(username, password, {
      platform: 'web',
      name: `Browser (${navigator.userAgent.slice(0, 40)})`,
    });
    return get().installSession(res);
  },

  installSession(res) {
    sessionEpoch++;
    resetPrivacySettingsRequests();
    tokenManager.setTokens(res.access_token, res.refresh_token);
    set({
      status: 'loading',
      me: res.user,
      workspaces: res.workspaces,
      currentWorkspace: res.workspaces[0] ?? null,
    });
    // Login responses need not carry notification settings; /me is authoritative.
    void get().bootstrap();
    return res.user.must_change_password ? 'must_change_password' : 'ok';
  },

  async logout() {
    sessionEpoch++;
    resetPrivacySettingsRequests();
    clearPrivacySession();
    translationCache.clearAll(); // FR-TR — never leaves the account's translations behind
    const revoke = endpoints.logout().catch(() => undefined);
    tokenManager.clear();
    set({ status: 'loading', me: null, workspaces: [], currentWorkspace: null });
    await resetSessionResources();
    await clearAllCaches();
    for (const key of Object.keys(window.sessionStorage)) {
      if (key.startsWith('orgchat.draft.')) window.sessionStorage.removeItem(key);
    }
    set({ status: 'anonymous', me: null, workspaces: [], currentWorkspace: null });
    void revoke;
  },

  applyMe(user) {
    const current = get().me;
    if (current === null || current.id !== user.id) return;
    set({ me: { ...current, ...user } });
  },

  switchWorkspace(slug) {
    const next = get().workspaces.find((w) => w.workspace.slug === slug) ?? null;
    window.localStorage.setItem(LAST_WS_KEY, slug);
    set({ currentWorkspace: next });
  },

  applyWorkspaces(list) {
    const cur = get().currentWorkspace;
    const fresh = cur ? list.find((w) => w.workspace.id === cur.workspace.id) : undefined;
    const same = cur !== null && fresh !== undefined
      && fresh.role === cur.role
      && fresh.workspace.slug === cur.workspace.slug
      && fresh.workspace.name === cur.workspace.name
      && fresh.workspace.status === cur.workspace.status
      && (fresh.workspace.avatar_attachment_id ?? null) === (cur.workspace.avatar_attachment_id ?? null);
    set({ workspaces: list, currentWorkspace: same ? cur : (fresh ?? cur) });
  },
}));
