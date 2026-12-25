export { MessageStore } from './message-store.js';
export type { GapFillRequest, MessageStoreState } from './message-store.js';
export { unreadTotals, readersAt } from './unread-calculator.js';
export { EventRouter } from './event-router.js';
export { backoffDelay, planSync } from './sync.js';
export type { SyncPlan } from './sync.js';
export { createAiStreamStore } from './ai-stream.js';
export type { AiStreamState, AiStreamStore } from './ai-stream.js';
export { parseMarkdown, parseInline } from './markdown.js';
export type { MdBlock, MdInlineNode } from './markdown.js';
export {
  CACHE_SCHEMA_VERSION,
  MemoryCacheAdapter,
  SchemaVersionGuard,
  scopeKey,
} from './cache.js';
export type { CacheAdapter, CacheScope, MemoryCacheOptions, OutboxAttachmentDraft, OutboxEntry, OutboxStatus } from './cache.js';
export { MemoryAiCacheAdapter } from './ai-cache.js';
export type { AiCacheAdapter, MemoryAiCacheOptions } from './ai-cache.js';
export { Outbox } from './outbox.js';
export type { OutboxDraft, OutboxOptions, OutboxSendFn, OutboxSendResult } from './outbox.js';
// NOTE: the contract test suites (cache.contract.js) are test-only — they
// import vitest, so they must never enter the production import graph.
// Consumers run them via the '@banana-chat/chat-core/contract' subpath.
export { RoomSync, ReadReceiptReporter } from './room-sync.js';
export { uploadTicket } from './upload.js';
export type { CompletedPart } from './upload.js';
export { applyRoomEvent } from './room-sync.js';
// FR-MSG-012 / DEC-098 — message reactions (optimistic toggle, realtime merge).
export { applyReactionsChanged, compareEmoji, reactToMessage, sortReactions, toggleReaction } from './reactions.js';
export type { ReactionApi } from './reactions.js';

export { TypingState, TypingPublisher } from './typing.js';
export { createUploadQueue, stagedFileKey, findDuplicateIndices, formatBytes } from './upload-queue.js';
export type { UploadQueue, QueueTask } from './upload-queue.js';
export {
  TRANSLATION_KEY_PREFIX,
  TRANSLATION_LANGUAGES,
  translationKey,
  createTranslationCache,
} from './translation-cache.js';
export type { TranslationCache, TranslationEntry, TranslationRecord, TranslationScope, TranslationStorage } from './translation-cache.js';

export { continuesMessage } from './message-layout.js';
export { roomListTime, roomPreviewText } from './room-list-presentation.js';
export type { RoomListTime, RoomPreviewOptions } from './room-list-presentation.js';
export { NotificationGate, DesktopNotificationGate, desktopNotificationBody, unreadTitle, workspaceUnreadTotal, syncAppBadge } from './notification.js';
export type { AlertKind, AppBadgeTarget } from './notification.js';
export { PrivacyLock, PRIVACY_MODE_STORAGE_KEY, MAX_PRIVACY_SUSPENSION_MS, parsePrivacyModeMirror, privacyModeMirrorValue } from './privacy-lock.js';
export { ticketKey, deadlineState } from './kanban.js';
export { CallAttempt, canRingCall } from './call.js';
// FR-CALL-009 / DEC-086: background survival + automatic rejoin decisions.
export {
  CALL_DISCONNECT_REASON,
  classifyDisconnect,
  MAX_RECONNECT_ATTEMPTS,
  RECONNECT_BASE_DELAY_MS,
  RECONNECT_MAX_DELAY_MS,
  reconnectDelayMs,
  shouldGiveUpReconnect,
  shouldPlayViaMediaElement,
} from './call-reconnect.js';
export type { CallDisconnectAction } from './call-reconnect.js';
export { meetingGuestName, meetingReturnPath } from './meeting.js';
// FR-MSG-013 / FR-KAN-007 / DEC-100 — ticket / meeting / external link cards.
export { classifyLink, extractLinkCards, linkPreviewLabel, ticketLinkUrl, ticketReturnPath } from './link-cards.js';
export type { LinkCard, LinkClass } from './link-cards.js';
// FR-PROF-009 / DEC-101 — avatar profile popup + 1-1 chat helpers.
export { classifyDmError, findExistingDmRoomId, isAiBotUsername } from './profile-popup.js';
export type { DmFailureKind } from './profile-popup.js';
export { editMarkdown } from './markdown-editor.js';
export type { MarkdownAction } from './markdown-editor.js';
export {
  focusedCallTrack,
  resolveCallStage,
  callTrackId,
  DEFAULT_CALL_GAIN,
  CALL_GAIN_MAX,
  CALL_GAIN_FALLBACK_MAX,
  callPlaybackGain,
  callGainCeiling,
  callGainPercent,
} from './call-presentation.js';
export type { CallTrackLike, CallStage, CallStageMode } from './call-presentation.js';
export {
  SECRET_EXPIRY_MIN_DAYS,
  SECRET_EXPIRY_MAX_DAYS,
  secretExpiryState,
  isSecretRoomActive,
  secretExpiryShort,
  secretExpiryAbsolute,
  filterExpiredRooms,
  nextSecretDeadline,
} from './secret-room.js';
export type { SecretRoomLike, SecretExpiryState } from './secret-room.js';

/**
 * FR-PCHAT-008 — public support chat. `packages/chat-core` is the ONLY place
 * this logic may live (CLAUDE.md); apps import from here, never reimplement.
 */
export {
  PUBLIC_CHAT_STATUSES,
  VISITOR_DISPLAY_NAME_MAX,
  agentExternalName,
  comparePublicChatRooms,
  filterPublicChatRooms,
  isPublicChatCode,
  matchesPublicChatFilters,
  needsReply,
  publicChatCanSend,
  publicChatClaimState,
  publicChatClosedReasonKey,
  publicChatComposerBannerKey,
  publicChatComposerState,
  publicChatLinkPath,
  publicChatStatusLabel,
  publicChatStatusLabelKey,
  publicChatStatusPublic,
  publicChatStatusPublicLabel,
  publicChatStatusTone,
  sortPublicChatQueue,
  visitorDisplayName,
} from './public-chat.js';
export type {
  PublicChatClaimState,
  PublicChatComposerContext,
  PublicChatComposerState,
  PublicChatRoomLike,
  PublicChatStatusTone,
} from './public-chat.js';
export {
  GROUP_EXPIRY_MAX_DAYS,
  GROUP_EXPIRY_MIN_DAYS,
  GROUP_PASSWORD_MAX,
  GROUP_PASSWORD_MIN,
  GROUP_TITLE_MAX,
  generateGroupPassword,
  groupPasswordStrength,
  isValidGroupPassword,
  isValidGroupTitle,
  parseGroupExpiryDays,
} from './public-chat-group.js';
export type { GroupPasswordStrength } from './public-chat-group.js';
export {
  isWebPushConfigured,
  webPushStatus,
  serviceWorkerUrl,
  resolveWebDeviceId,
  mintWebDeviceId,
  webDeviceIdKey,
  isDeviceForbidden,
  withDeviceIdRecovery,
  WEB_DEVICE_ID_KEY,
} from './web-push.js';
export type { FirebaseWebConfig, WebPushEnvironment, WebPushStatus } from './web-push.js';
export { DEVICE_ID_PATTERN, generateDeviceId, isValidDeviceId } from './device-id.js';
// FR-PROF-006 / DEC-088 — avatar file rules, crop math, render source.
export {
  AVATAR_MAX_BYTES,
  AVATAR_MAX_ZOOM,
  AVATAR_MIME_TYPES,
  AVATAR_MIN_ZOOM,
  AVATAR_OUTPUT_MAX_PX,
  avatarSource,
  checkAvatarFile,
  clampCrop,
  cropCoverScale,
  cropOutputSize,
  cropSourceRect,
  panCrop,
  parseParticipantAvatar,
  zoomCrop,
} from './avatar.js';
export type { AvatarCrop, AvatarFileCheck, AvatarImageSize, AvatarMimeType } from './avatar.js';
export { pastedImageName, selectPastedImages } from './paste.js';
export type { PastedImageNameInput, PasteImageSelection, PasteItemLike, PasteSnapshot } from './paste.js';
