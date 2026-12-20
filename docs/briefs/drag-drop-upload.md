# Drag & drop file upload — approved design (2026-12-20)

User-approved plan. This brief is the source of truth for scope; mirror final
decisions into `PRODUCT_SPEC.md` (requirements, next free DEC number, TC ids,
changelog) as part of the work.

## Goal

Drag files from the OS onto the active DM/group chat surface. A polished
overlay appears; dropping stages attachments into the composer tray and starts
uploading. The user composes an optional caption and sends manually.
**Never auto-send on drop.**

## Drop zone overlay (drag session)

- Applies only to the active room's conversation surface + composer. Not the
  room sidebar, settings, login, public chat, AI assistant pane, avatar editor.
- Soft glass style: translucent surface (85–92% light / 90–95% dark),
  `backdrop-filter: blur(4–6px)`, 2px dashed border in the Banana yellow
  accent, 24px radius (18px mobile), 16px inset (10px mobile).
- Center: large upload icon (nested-documents stack + count badge when the
  browser exposes a count), title "วางไฟล์ที่นี่ / Drop files here",
  subtitle "เพื่อแนบใน {roomName} / Attach to {roomName}",
  supporting line "รูปภาพ · วิดีโอ · เอกสาร".
- Fade+scale 180ms in, 120ms out; honor `prefers-reduced-motion`.
- Overlay is `pointer-events: none` (it must not cause dragleave loops).
- No layout shift, no scroll jump, sidebar untouched.

## Drag engine (`useChatFileDrop`)

- Enter/over/leave/drop/dragend on the chat surface; guard with a drag-depth
  `useRef` counter so crossing bubbles never flickers the overlay.
- Only `dataTransfer.types.includes('Files')` opens the overlay. Text drags,
  URL drags, and internal UI reorder drags pass through untouched. Read actual
  `File` objects only in `drop`; copy them out before any async work.
- `onDragOver` must `preventDefault()` (else the browser opens the file).
- Add a window-level file-only navigation guard while the chat view is
  mounted: a drop outside the chat surface must neither navigate nor attach.
  Remove listeners on unmount; reset on Escape, `visibilitychange`, `blur`,
  room change.
- Folders are rejected with a friendly message; files among a mixed drop
  (folder + files) are still accepted. Never auto-expand folders.
- Room identity checked at drop: if the room changed mid-drag, reset the
  session and attach to nothing.

## Attachment tray (shared by drop + picker + paste)

One tray above the composer, fed by the single `addFiles()` entry point.
`useUploader` remains the only upload-state owner (no second instance).
Composer keeps its per-room lifecycle (`key={me.id}:{roomId}`).

- Cards:
  - Image: thumbnail via `URL.createObjectURL()` (cover crop), size, remove ×,
    click opens local preview; revoke URLs on removal/unmount/logout.
  - Video: best-effort thumbnail + duration from metadata; play icon overlay;
    preview failure must not fail the upload; no autoplay.
  - Document: type-colored card (PDF red, Word blue, Excel green, PPT orange,
    archive amber, text slate, audio purple, other neutral) with name + size.
  - Long/Thai filenames: truncate gracefully, no layout break at 320px.
- Tray header: count + total size + "ลบทั้งหมด / Remove all"; `+` button adds
  more via the existing file input. Horizontal scroll when overflowing; newest
  item scrolls into view.
- Status per card: queued → creating → uploading (real byte progress,
  `role="progressbar"`) → processing → ready / error. Use indeterminate
  animation where no real progress exists. Never fabricate percentages.
- Retry per failed file (hidden for permanent errors like blocked type/size).
  Error card shows a short human message, not backend internals.
- Mixed valid/invalid drop: stage the valid ones, show ONE summary error block
  listing rejected files and reasons (no toast storm).
- Duplicate detection within the current tray only (name+size+lastModified+
  type): warn "ไฟล์นี้ถูกแนบไว้แล้ว"; allow override rather than silently
  dropping.

## Send guard fix (existing bug — fix in this feature)

Current `Composer.tsx`: `canSend = body.trim() !== '' || sendable` lets a
message send with attachments still queued/uploading/failed (they're then
filtered out at send time → partial attachment loss). Replace with:

```ts
const canSend = (hasText || staged.length > 0)
  && staged.every(s => s.status === 'ready' || s.status === 'processing')
  && !submitting.current;
```

Same single condition must gate the send button, Enter key, and `send()`.
Pressing Enter mid-upload shows a hint ("กรุณารอให้อัปโหลดไฟล์เสร็จก่อนส่ง"),
never auto-sends later. No auto-send queue.

## Upload pipeline

- Reuse `useUploader` → `uploadTicket` → API-060 presigned PUT (+multipart
  >50MB) → complete → outbox send. No new upload API, no new tables.
- Concurrency cap: 3 active uploads (configurable constant); queued files
  start as slots free. Preserve user selection order for display AND send
  order — never completion order.
- Cancel (× on a card): abort the XHR where transport allows, stop polling,
  don't create tickets for queued files, revoke blob URL, remove the card;
  late responses must not resurrect it. Orphan cleanup stays server-side as
  today (pending purge).
- Validation mirrors the server floor already mirrored in `useUploader`
  (blocked extensions, size limits from settings/API errors). The client
  never duplicates limits it can't know; permanent rejects come from API 422s
  mapped to friendly i18n strings.

## Isolation & races

- No cross-room leaks: staged state and in-flight callbacks are bound to the
  composing room; switching rooms mid-upload follows existing composer
  lifecycle (state resets with the room key). Warn-before-unload only if the
  existing app already has such a guard — do not add a new blocking dialog.
- Logout / account switch: cancel queue, revoke URLs, clear state; no stale
  callback may render or send after auth loss (`sessionEpoch`-style guard if
  one exists).
- Send-then-drop race: files dropped during submit belong to the next message,
  never to the just-sent one.

## Accessibility & i18n

- Attach button tooltip mentions drag: "แนบไฟล์ หรือลากไฟล์มาวางในห้องแชท /
  Attach files or drag them into the chat".
- Remove/retry buttons have `aria-label` with the filename; add/remove/ready/
  error announced via `aria-live="polite"`; no per-percent announcements.
- Full keyboard path: attach, remove, retry, send. Focus stays sane after
  card removal. Zoom 200% usable; no horizontal page overflow at 320px.
- All new strings via `packages/shared/i18n/th.json` + `en.json`
  (`chat.dnd.*`, `chat.attach.*`). No raw exceptions or signed URLs in UI.

## Testing (red → green, regression first)

- Start with a failing regression test for the send-guard bug
  (text + in-flight upload currently sends partial attachments).
- Playwright e2e (`apps/web/e2e/ui/drag-drop.spec.ts`,
  `attachment-tray.spec.ts`) using `DataTransfer` dispatches against the
  existing `installChatFixture` harness; cover: overlay show/hide/no-flicker,
  multi-file drop, tray unify (drop+picker+paste), progress/ready/error/retry/
  cancel, send guard, room isolation, mixed invalid drop, folder reject,
  light/dark/mobile viewports.
- Target the 70 DND cases from the approved plan as the coverage map; record
  real PASS/FAIL/NOT TESTED per case in the report — never fabricate.
- Regression suites to keep green: `paste.spec.ts`, `composer-enter.spec.ts`,
  AI translation UI, avatar upload, public chat upload path, chat-core unit
  tests. Baseline any pre-existing failures in a pristine worktree and prove
  they're unrelated.

## Deliverables

1. Implementation per above (web only; native mobile and public-chat surfaces
   are out of scope this phase).
2. Test report `docs/test-reports/<today>-drag-drop-upload/README.md` +
   ≥16 PNGs from the running SPA (before-drag, overlay single/multi, image
   preview, mixed tray, progress, ready, error+retry, invalid summary, reply
   with attachments, sent message, dark overlay, dark tray, mobile, tablet,
   long Thai filename) + optional short `.webm` interaction recording, with
   the capture harness committed as a re-runnable artifact.
3. PRODUCT_SPEC.md: FR-WEB-DND requirements, TC-WEB-DND-001..070 ids, DEC
   entry (next free number) with the send-guard fix rationale and rejected
   alternatives (auto-send on drop; drop-on-sidebar; auto folder expand),
   changelog entry; brief linked. openapi.yaml only if an API contract
   actually changed (it should not).
4. Commit + push to `origin/main` (direct push, red→green sequence,
   conventional messages).
5. Deploy staging per `docs/deploy.md`: `/data/banana-chat-glm` via `./dc`,
   rebuild nginx (SPA changed) and api/worker/scheduler only if backend files
   changed (this feature should be frontend-only + possibly none). Tag
   rollback images first. Verify: containers healthy, `/api/v1/health`, new
   JS bundle reachable from the public URL, drag-drop works against staging
   with a QA account; attach results to the report.
6. **Production (`chat.gamecoms.net`) is out of scope — never touch it.**
7. Final report: summary, commit hashes, exact test counts, deviations +
   why, report/screenshot paths, staging verification output, rollback tags.
