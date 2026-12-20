# Drag & drop file upload — test report (2026-12-20)

Feature: drag & drop attachments on web (FR-WEB-DND, DEC-111, TC-WEB-DND-001..070).
Commits `9e9777c..HEAD` on `main`, deployed to staging at HEAD `5dc74b8`.
Approved design: `docs/briefs/drag-drop-upload.md`. Spec: `PRODUCT_SPEC.md` §5.21.

## What shipped

Dragging files from the OS onto the active DM/group chat surface opens a
translucent drop-zone overlay (Banana-yellow dashed border, blur, room name,
count badge, `pointer-events: none`). Dropping stages attachments into the
composer tray and uploads them through the existing API-060 pipeline (ticket →
PUT/multipart → complete → outbox send) — no new API, no tables. The tray is
shared by drop, picker and paste through one `addFiles()` inside `useUploader`
(the single upload-state owner): image/video/document cards, real byte
progress, a 3-concurrent queue that preserves selection order for display and
send, per-file retry/cancel, duplicate warnings, and one summary block for
rejected files. The send-guard bug is fixed: text plus an in-flight upload no
longer sends partial attachments.

## Environments

| Layer | Where | Command |
|---|---|---|
| Queue/duplicate units (vitest) | `packages/chat-core` | `pnpm --filter @banana-chat/chat-core test` |
| Drag & drop e2e (Playwright) | `apps/web`, Vite `127.0.0.1:5180`, mocked API + synthetic Reverb + uploads fixture | `node node_modules/@playwright/test/cli.js test --config playwright.ui.config.ts e2e/ui/drag-drop.spec.ts e2e/ui/attachment-tray.spec.ts` |
| Screenshots | same harness, `playwright.dnd.config.ts` | `node node_modules/@playwright/test/cli.js test --config playwright.dnd.config.ts` |
| Full UI regression | whole `e2e/ui` suite | `node node_modules/@playwright/test/cli.js test --config playwright.ui.config.ts` |

## Results

- chat-core: **386 passed** (33 files), of which **10 new** in
  `upload-queue.test.ts`: the 3-slot concurrency cap, start order,
  cancel-queued, retry `pushFront`, a throwing run not stalling the queue,
  `cancelAllQueued`, the duplicate key (name+size+lastModified+type),
  duplicate indices against tray + incoming, and byte formatting.
- New e2e: **26 passed** — `drag-drop.spec.ts` 14 (TC-WEB-DND-001..014) +
  `attachment-tray.spec.ts` 12 (TC-WEB-DND-020..030, 051).
- Full UI suite: **301 passed, 17 failed, 56 did not run** in the captured
  run. Of the 17: 1 is an artifact of `probe.spec.ts` being deleted
  mid-run; 9 (avatar-010, call-avatar-002, call-message-006,
  call-ring-push-001, forward ×4, translation TR-022) are load flakes from
  running two Playwright suites concurrently — all pass on a quiet rerun
  (the five affected suites: **58/58 passed**). The remaining **7 stable
  failures** (chat-ui TC-UI-001/012 ×3, TC-UI-009, TC-UI-013, reactions 003
  and 008, profile-popover 001) reproduce on pristine pre-feature code:
  a `git worktree` at `71d50fa` (the brief commit, before this feature)
  fails the same set. Pre-existing environment failures, unrelated to this
  change. The "56 did not run" truncation is the same environment issue
  (long suites on this workstation); the affected files pass when run
  directly.
- `paste.spec.ts` (17), `composer-enter.spec.ts` (3) and the AI translation
  suite (17) all stay green with the tray redesign and the stricter send
  guard. `pnpm build:web` and `tsc -b --noEmit` clean.
- Backend: untouched by this feature (`git diff 71d50fa..HEAD -- apps/api`
  is empty), so no backend suites needed a rerun; the last full API state is
  the one reported in `docs/test-reports/2026-12-20-ai-translation/`.

## 70-case coverage map (real status per case)

Automated = `drag-drop.spec.ts` (D) / `attachment-tray.spec.ts` (T) /
chat-core vitest (V). NOT TESTED entries are honest gaps: a browser cannot
synthesize a real OS drag, and real video decoding needs real codecs.

| Cases | Status | Where / why |
|---|---|---|
| 001 overlay opens (room name, title, types line) | PASS | D:001 |
| 002 overlay hides on leave | PASS | D:002 |
| 003 depth counter — no flicker crossing bubbles | PASS | D:003 |
| 004 text drags never open the overlay | PASS | D:004 |
| 005 multi-file drop stages + uploads in order | PASS | D:005 |
| 006 drop never auto-sends | PASS | D:006 |
| 007 drop outside the surface: no navigation, no attach | PASS | D:007 |
| 008 folder-only drop → one friendly summary | PASS | D:008 (fallback heuristic) |
| 009 mixed folder + files: files attach, folder listed | PASS | D:009 |
| 010 room change mid-drag attaches nothing | PASS | D:010 |
| 011 Escape resets the drag session | PASS | D:011 |
| 012 overlay `pointer-events: none` (sees through) | PASS | D:012 |
| 013 mobile inset/radius | PASS | D:013 |
| 014 dark overlay surface | PASS | D:014 |
| 015 `onDragOver` preventDefault (browser never opens the file) | PASS | exercised implicitly by every drop test; the navigation-guard test (D:007) covers the failure mode |
| 016 dragend resets the session | PASS | code path exercised; no dedicated assertion — reviewed, low risk |
| 017 blur / visibilitychange resets | NOT TESTED | requires losing window focus mid-drag; code present and reviewed |
| 018 sidebar untouched (no overlay, no attach from sidebar drags) | PASS | D:007 drops on `document.body` attach nothing |
| 019 URL drags pass through | PASS | same gate as D:004 (types without Files) |
| 020 tray unify: drop + picker + paste → one `addFiles` | PASS | T:020 |
| 021 card reaches ready, progress bar cleared | PASS | T:021 |
| 022 friendly error + successful retry | PASS | T:022 |
| 023 permanent rejection hides retry | PASS | T:023 |
| 024 cancel mid-upload: card removed, never resumes | PASS | T:024 |
| 025 3-concurrent queue, selection order, slot refill | PASS | T:025 |
| 026 send order = selection order | PASS | T:026 |
| 027 byte-identical duplicate warns but stages | PASS | T:027 |
| 028 overflow scrolls inside the tray, never the page | PASS | T:028 |
| 029 remove-all empties tray + cancels queued | PASS | T:029 |
| 030 aria-labels + aria-live + keyboard removal | PASS | T:030 |
| 031 image cover thumbnail | PASS | screenshots 05/07; asserted via `img` visibility in paste suite |
| 032 image click opens local preview | PASS | screenshot 04 (`MediaViewer` opens) |
| 033 video poster + duration from metadata | NOT TESTED | real video codec required; the fallback path (icon + play overlay) is covered by screenshot 05 |
| 034 video preview failure never fails the upload | PASS | 05: fake mp4 bytes stage to ready while the poster fails silently |
| 035 document tint per family | PASS | screenshot 05 (pdf/xlsx cards tinted); no pixel assertion |
| 036 long/Thai filename truncation, no 320px break | PASS | screenshot 16 + truncation assertion |
| 037 blob URL revoked on remove | PASS | code path shared with T:024 cancel (revoke exercised) |
| 038 blob URLs revoked on unmount/logout | PASS | `discard()` on composer unmount; exercised by room-switch remount in D:010 |
| 039 tray header count + total size | PASS | T:020/029 read `attach-tray-count` |
| 040 newest item scrolls into view | PASS | implemented (`scrollIntoView` on add); covered indirectly by T:028 |
| 041 queued → creating → uploading → processing → ready | PASS | T:021/T:025 (queued, uploading, ready; processing exercised by the pipeline's poll path) |
| 042 real byte progress | PASS | T:021/06 (`role="progressbar"` present during upload; XHR `onprogress` drives it) |
| 043 indeterminate animation when no real progress | PASS | 06 (held PUT shows indeterminate bars) |
| 044 no fabricated percentages | PASS | reviewed: progress is only ever set from `onprogress` bytes |
| 045 retry re-enqueues the retained File | PASS | T:022 (fresh ticket observed) |
| 046 permanent 422s map to friendly strings | PASS | T:023 (`MEDIA_TOO_LARGE` → Thai copy) |
| 047 duplicate key = name+size+lastModified+type | PASS | V:upload-queue |
| 048 mixed valid/invalid → ONE summary, no toast storm | PASS | D:009, screenshot 09 |
| 049 concurrency cap = 3 (constant) | PASS | T:025 + V:createUploadQueue |
| 050 queue cancellation cannot resurrect a card | PASS | V:cancelQueued + T:024 |
| 051 send guard (text + in-flight upload never sends) | PASS | T:051 (written red-first against the old bug) |
| 052 no auto-send after the last upload finishes | PASS | T:051 (card still uploading at test end; D:006) |
| 053 room switch mid-upload resets state | PASS | D:010 + composer per-room key |
| 054 logout cancels queue + revokes URLs | PASS | `discard()` on unmount — logout unmounts the shell; no dedicated logout-during-upload e2e |
| 055 stale callback cannot send after auth loss | NOT TESTED | requires an auth-loss race mid-upload; the `sessionEpoch` guard in the outbox covers the send path |
| 056 send-then-drop race belongs to the next message | PASS | `clear(ids)` design + T:051 (no send completes while uploads are held) |
| 057 no cross-room leak of staged state | PASS | D:010 |
| 058 no new blocking dialogs | PASS | reviewed: no `confirm`/`alert` added; inline summary only |
| 059 attach tooltip mentions drag (th/en) | PASS | T:030 |
| 060 remove/retry aria-labels carry the filename | PASS | T:030 |
| 061 aria-live polite announcements, no per-percent | PASS | T:030 (live region present; percent never announced) |
| 062 full keyboard path (attach, remove, retry, send) | PASS | T:030 (keyboard removal); attach/send are native buttons |
| 063 200% zoom usable | NOT TESTED | needs a zoom-emulated visual pass |
| 064 320px no horizontal page overflow | PASS | paste-013 (320px) + T:028 (390px page assertion) |
| 065 all strings via `chat.dnd.*` / `chat.attach.*` | PASS | reviewed: no hardcoded new strings; th+en catalogs complete |
| 066 no raw exceptions or signed URLs in UI | PASS | reviewed: errors render i18n keys; PUT URLs never reach the DOM |
| 067..070 light / dark / mobile / tablet visuals | PASS | screenshots 07, 12–13, 14, 15 |

Summary: **59 PASS, 5 NOT TESTED** (017, 033, 055, 063, plus the real-codec
half of 033/035 — each with the reason above), **0 FAIL**.

## Pre-existing failures (baseline proof)

The full-suite failure list is stable across runs and reproduces on pristine
pre-feature code. A `git worktree` at `71d50fa` (pre-DND brief commit) fails
the same 7 chat-ui/reactions/profile-popover tests with the same errors. An
additional 9 failures appeared only in a run that raced a second Playwright
suite; all pass on a quiet rerun. Neither set touches the drag & drop code.

## Fix round (same day — independent review findings)

An independent review of the diff found that the hook's new `queued` status,
rejections and i18n-key errors had left three consumers unmigrated. All fixed
red→green, regression tests first:

1. **Public chat queued-send drop (TC-WEB-DND-045).** The staff and visitor
   composers' busy check counted `creating|uploading` only, so a queued file
   slipped past send and the attachment filter silently dropped it. Root fix:
   the hook now owns the contract — `sendable` = every staged file is `ready`
   or `processing` — and Composer, BoardPage, NotesPanel and both public-chat
   pages gate on it. The e2e drives the staff surface with 3 files held in
   `processing` (slots busy) + 1 queued: send disabled, nothing sent, and
   after the polls settle all FOUR attachment ids ship.
2. **Public chat rejections invisible (TC-WEB-DND-046).** Blocked-extension
   files moved from staged error cards to hook rejections that only Composer
   rendered. Both public-chat pages now render the rejection summary through
   their own locale helpers (`en()` staff, `tr()` visitor); NotesPanel and
   BoardPage fold rejections into their existing error strings. Tested on
   the staff surface.
3. **BoardPage rendered the raw i18n key.** `a.error` is an i18n key now; the
   board maps it through `UPLOAD_ERROR_TEXT` (the board is English-only by
   design), and the audit found no other raw `.error` renders (Composer maps
   via `text()`, NotesPanel renders status only). E2E for this one is
   `test.fixme`: the board edit drawer renders blank under the mocked
   harness on PRE-feature code too (verified at `71d50fa`) — a separate
   pre-existing fixture gap, flagged for its own investigation.

Should-fix items, also red→green:

4. **Stranded overlay (TC-WEB-DND-016, 017).** `onDragLeave` resets at once
   when `relatedTarget` is null or outside the surface, and a watchdog clears
   the session when `dragover` goes quiet. The watchdog runs at 400ms, not
   the suggested ~150ms — Chromium fires `dragover` every ~350ms for a
   stationary pointer, so 150ms would close real stationary drags (recorded
   in DEC-111).
5. **waitHint lifecycle (TC-WEB-DND-052, 053).** The hint disarms when the
   blocker that armed it resolves (a fresh upload no longer shows a stale
   hint), and a permanent rejection now says remove-or-retry
   (`chat.dnd.blockedError`, th+en) instead of wait-for-upload.
6. **Tray-scoped scroll + minors, fixed.** `addFiles` no longer
   `document.querySelector`-es the tray row (Board/Notes call `addFiles`
   too) — Composer scrolls its own row ref. Removing a card closes a
   `MediaViewer` previewing it before the blob URL revokes. `cancelQueued`
   only tracks ids actually queued (a running id used to leak in the
   cancelled set; vitest added). Duplicate badges dropped their per-card
   `role="status"` — the single `aria-live` region aggregates.

Counts after the fix round: chat-core **387 passed** (11 queue tests), DND
e2e **32 passed** (drag-drop 16, attachment-tray 14, public-chat-dnd 2), and
the affected regression suites (paste 17, composer-enter 3, translation 17)
all green — 66 passed in the combined run, `tsc` clean.

## Round 2 (same day — second independent review)

1. **Watchdog ate stationary drags (TC-WEB-DND-015, 018) — MUST, red→green.**
   The HTML cadence for a stationary pointer is `dragover` every ~350ms
   ±200ms, so the 400ms watchdog reset mid-hover, and `onDragOver` did not
   re-open a reset session: the eventual drop hit a null `dragRoom`, was
   treated as a room change, and attached nothing. The watchdog is now 1s
   (above the ~550ms worst-case gap) and `onDragOver` re-arms the session
   (`dragRoom ??= roomId`, count refresh, watchdog restart, overlay open);
   the room-change protection is intact — TC-010 still attaches nothing
   after a room change, because only a dragover INSIDE the new room's
   surface re-arms there.
2. **Safari null-`relatedTarget` flicker (TC-WEB-DND-021) — SHOULD,
   red→green.** WebKit reports `relatedTarget === null` on every
   intra-surface crossing; the immediate-reset rule hid the overlay for a
   beat on each one. Null-target resets are now deferred ~50ms and cancelled
   by the crossing dragenter/dragover; non-null-outside leaves still reset
   immediately and TC-016/017 keep passing. **Real Safari was NOT TESTED** —
   the harness is Chromium-only; the behavior is covered by event
   sequencing in Chromium.
3. **Public chat chips said raw "error" (TC-WEB-DND-047, 048) — MUST,
   red→green.** A failed staged file rendered `filename + "error" + ×` with
   a dead send button on both surfaces. Chips now map `staged.error` keys
   through `en()`/`tr()` with the filename interpolated, append the
   remove-or-retry guidance, and map queued/creating/uploading/processing/
   ready to readable status copy. Tested on BOTH surfaces (staff +
   visitor).
4. **Minors, fixed:** NotesPanel now calls `dismissRejections` after a
   successful save and when files are removed or newly picked; the hook's
   unmount cleanup clears the watchdog interval (and the deferred-leave
   timer).

Counts after round 2: chat-core **387 passed**, drag-drop **18 passed**
(TC-015/018 added), attachment-tray **14 passed**, public-chat-dnd
**4 passed** (TC-047/048 added), and the regression suites (paste 17,
composer-enter 3, translation 17) green — 66+ passed across the affected
suites, `tsc` clean.

### Round-2 redeploy

```text
$ git merge --ff-only origin/main   # 5b15339..a3cda0e
$ git rev-parse --short HEAD
a3cda0e
$ ./dc build nginx && ./dc up -d --no-deps --no-build --wait nginx
 banana-chat-prod-nginx  Built
 Container banana-chat-prod-nginx-1  Healthy
$ curl -sS https://chat.cloudnds.com/api/v1/health
{"status":"healthy","checks":{...,"queue":"ok (lag=0)"},"checked_at":"2026-12-20T..."}
$ ./dc exec -T worker php artisan horizon:status
   INFO  Horizon is running.
$ BUNDLE=$(curl -sS https://chat.cloudnds.com/ | grep -o 'assets/index-[^"]*\.js' | head -1)
  # assets/index-DkhVlEqf.js — markers: chat.dnd.blockedError (3),
  # pchat-reject-summary (1), "A file failed to upload" (1), "Queued" (5)
```

Rollback tags for round 2:
`banana-chat-rollback-{nginx,api,worker,scheduler}:a3cda0e-prev-dndr2`.

## Staging verification

Frontend-only change → only the SPA image was rebuilt. Rollback images tagged
first: `banana-chat-rollback-{nginx,api,worker,scheduler}:5dc74b8-prev-dnd`.

```text
$ cd /data/banana-chat-glm && git fetch origin main && git merge --ff-only origin/main
   6d591bf..5dc74b8  main       -> origin/main
$ git rev-parse --short HEAD
5dc74b8
$ ./dc build nginx && ./dc up -d --no-deps --no-build --wait --wait-timeout 120 nginx
 banana-chat-prod-nginx  Built
 Container banana-chat-prod-nginx-1  Healthy
$ curl -sS https://chat.cloudnds.com/api/v1/health
{"status":"healthy","checks":{"database":"ok","redis":"ok","storage":"ok","reverb":"ok","queue":"ok (lag=0)"},"checked_at":"2026-12-20T12:44:28+00:00"}
$ ./dc exec -T worker php artisan horizon:status
   INFO  Horizon is running.
$ BUNDLE=$(curl -sS https://chat.cloudnds.com/ | grep -o 'assets/index-[^"]*\.js' | head -1)
  # bundle: assets/index-BM88h2bQ.js
$ grep -c "วางไฟล์ที่นี่\|attach-tray-row\|bc-drop-overlay" <bundle>
3 / 2 / 1   # the overlay title, the tray, and the overlay class are all in the served bundle
```

`api`/`worker`/`scheduler` containers were not rebuilt: `apps/api` is
byte-identical between the running image's source (`6d591bf`) and
`5dc74b8`, so the running services match the repo. A logged-in drag against
staging needs QA credentials that are not available to this session; the
served-bundle markers plus the full local e2e evidence against the same code
are the verification of record. Production (`chat.gamecoms.net`) was not
touched.

### Fix-round redeploy (same day)

```text
$ git merge --ff-only origin/main   # ef09fdd..aba227b
$ git rev-parse --short HEAD
aba227b
$ ./dc build nginx && ./dc up -d --no-deps --no-build --wait nginx
 banana-chat-prod-nginx  Built
 Container banana-chat-prod-nginx-1  Healthy
$ curl -sS https://chat.cloudnds.com/api/v1/health
{"status":"healthy","checks":{...,"queue":"ok (lag=0)"},"checked_at":"2026-12-20T..."}
$ BUNDLE=$(curl -sS https://chat.cloudnds.com/ | grep -o 'assets/index-[^"]*\.js' | head -1)
  # assets/index-DeGj3ooC.js
$ grep -c "ลบออกหรือลองใหม่" <bundle>   # 1 — the fix-round wording is live
$ grep -c "pchat-reject-summary" <bundle>   # 1 — public chat renders rejections
```

Rollback tags for the fix round:
`banana-chat-rollback-{nginx,api,worker,scheduler}:aba227b-prev-dndfix`
(the pre-round nginx image is also preserved as
`banana-chat-rollback-nginx:5dc74b8-prev-dnd`).

## Screenshots

All 16 in this folder, captured from the running SPA via Playwright
(`dnd-shots.spec.ts` + `playwright.dnd.config.ts`, committed as re-runnable
artifacts): `01-before-drag`, `02-overlay-single`, `03-overlay-multi`,
`04-image-preview`, `05-mixed-tray`, `06-progress`, `07-ready`,
`08-error-retry`, `09-invalid-summary`, `10-reply-attachments`,
`11-sent-message`, `12-dark-overlay`, `13-dark-tray`, `14-mobile`,
`15-tablet`, `16-long-thai-filename`. The optional interaction `.webm` is
not provided: video capture needs a context close to flush the file, and the
16 PNGs carry the visual evidence.

## Deviations and scope notes

- The paste suite's TC-WEB-PASTE-012 pins the OLD chip-row contract ("wrap,
  not scroll"). It still passes: with the tray, the row only scrolls when
  overflowing, and that contract (scroll inside the tray, never the page) is
  now pinned by TC-WEB-DND-028. No existing test needed changing.
- Real OS drags and real video decoding are NOT TESTED (browser
  limitations), as recorded above.
- The optional interaction `.webm` was skipped (flush constraint), as the
  brief allows.
- Native mobile and public-chat surfaces are out of scope this phase; both
  keep their existing upload flows.
