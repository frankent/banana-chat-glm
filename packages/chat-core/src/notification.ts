/** FR-NOTI-007: per-session deduplication and burst limiting. */
export class NotificationGate {
  private seen = new Set<string>();
  private lastPlayed = -Infinity;
  accept(id: string, enabled: boolean, focused: boolean, now: number): boolean {
    if (this.seen.has(id)) return false;
    this.seen.add(id);
    if (this.seen.size > 1000) this.seen.delete(this.seen.values().next().value!);
    if (!enabled || focused || now - this.lastPlayed < 1000) return false;
    this.lastPlayed = now;
    return true;
  }
}
/**
 * FR-NOTI-007/DEC-082 — N stays the cross-workspace total (unchanged); only
 * the trailing label changes with the active workspace. `activeWorkspaceName`
 * is the CURRENT workspace's own name, not a system-wide setting — there is
 * deliberately no admin-configurable app name, only a logo (see Logo.tsx).
 * No active workspace (or logged out) falls back to the product name.
 */
export function unreadTitle(workspaces: ReadonlyArray<{total_unread: number}>, activeWorkspaceName?: string | null): string {
  const count = workspaceUnreadTotal(workspaces);
  const label = activeWorkspaceName ?? 'Banana Chat';
  return `${count > 0 ? `(${count}) ` : ''}${label}`;
}

/** FR-NOTI-007: the cross-workspace unread total shown by the title and the app badge. */
export function workspaceUnreadTotal(workspaces: ReadonlyArray<{total_unread: number}>): number {
  return workspaces.reduce((sum, workspace) => sum + Math.max(0, workspace.total_unread), 0);
}

/** The Badging API subset of `navigator`; both methods are absent where unsupported. */
export interface AppBadgeTarget {
  setAppBadge?: (count: number) => Promise<void>;
  clearAppBadge?: () => Promise<void>;
}

/**
 * FR-NOTI-007 / DEC-113 — unread count on the installed web app's icon.
 * Best effort: a browser may reject (Safari without notification permission),
 * and a badge failure must never surface to the user.
 */
export function syncAppBadge(target: AppBadgeTarget, count: number): void {
  const request = count > 0 ? target.setAppBadge?.(count) : target.clearAppBadge?.();
  request?.catch(() => {});
}

/** Alert kinds carried by EVT-063 `notification.alert` (NotificationAlert.php:36). */
export type AlertKind = 'message' | 'mention' | 'call' | (string & {});

/**
 * FR-NOTI-003 — popup admission, kept separate from {@link NotificationGate}.
 *
 * The gate throttles to one accept per second, which is right for an audio chime
 * and wrong for OS popups: two messages in the same second are two things you want
 * to see, and the OS already coalesces by tag. It also folds dedupe and rate limit
 * into a single boolean, so calling it twice (once for sound, once for a popup)
 * would consume the dedupe on the first call. Hence a second, throttle-free gate.
 */
export class DesktopNotificationGate {
  private seen = new Set<string>();

  constructor(private readonly limit = 500) {}

  /** True the first time an alert id is offered, false for every repeat. */
  accept(id: string): boolean {
    if (this.seen.has(id)) return false;
    this.seen.add(id);
    if (this.seen.size > this.limit) this.seen.delete(this.seen.values().next().value!);
    return true;
  }
}

/**
 * Popup body text. EVT-063 is deliberately content-free ({id, room_id, kind}), so
 * there is no message text to show here without an extra fetch — and defaulting to
 * a generic line also means a desktop popup can never leak message content onto a
 * shared screen, the same guarantee `preview_in_push=false` gives on mobile.
 */
export function desktopNotificationBody(kind: AlertKind, options: { privacyMode?: boolean; locale?: 'th' | 'en' } = {}): string {
  // FR-NOTI-008 / DEC-087: exact shared push vocabulary; never interpolate untrusted alert data.
  if (options.privacyMode) {
    const english = options.locale === 'en';
    switch (kind) {
      case 'mention': return english ? 'You were mentioned' : 'มีการกล่าวถึงคุณ';
      case 'photo':
      case 'image': return english ? 'New photo' : 'รูปภาพใหม่';
      case 'video': return english ? 'New video' : 'วิดีโอใหม่';
      case 'file': return english ? 'New file' : 'ไฟล์ใหม่';
      case 'call': return english ? 'Incoming call' : 'สายเรียกเข้า';
      default: return english ? 'New message' : 'ข้อความใหม่';
    }
  }
  switch (kind) {
    case 'mention':
      return 'มีคนกล่าวถึงคุณ';
    case 'call':
      return 'สายเรียกเข้า';
    default:
      return 'ข้อความใหม่';
  }
}
