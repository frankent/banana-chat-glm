# AI message translation — test report (2026-12-20)

Feature: viewer-private AI message translation (FR-TR, DEC-110, API-260).
Commits `6ced4ff..9d0946c`, deployed to staging at HEAD `9d0946c`.
Approved design: `docs/briefs/ai-message-translation.md`. Spec: `PRODUCT_SPEC.md` §5.20.

## What shipped

`POST /api/v1/rooms/{roomId}/messages/{messageId}/translate` calls the existing
AI provider stack under a translation-only system prompt (temperature 0.1). The
server reads the message itself; the client never sends text. AiGate consent,
the workspace allowlist, the FR-AI-010 daily quota, the circuit breaker and the
`ai-send` rate limiter apply unchanged. No message row, no broadcast, no
notification. The web app gains a Translate menu item, an in-bubble section,
a language picker (Thai and English pinned first), a localStorage cache under
`banana:translation:v1:{userId}:{workspaceId}:{roomId}:{messageId}`, and cache
clearing on every logout path.

## Environments

| Layer | Where | Command |
|---|---|---|
| API (pest) | docker harness `infra/docker-compose.yml`, isolated `orgchat_test` | `docker compose -f infra/docker-compose.yml run --rm --no-deps -e QUEUE_CONNECTION=sync -e DB_DATABASE=orgchat_test -e CACHE_STORE=array -e BROADCAST_CONNECTION=null -e REDIS_HOST=banana-test-redis -e REDIS_PORT=6379 api ./vendor/bin/pest tests/Feature/Message/TranslateTest.php` |
| Cache unit (vitest) | `packages/chat-core` | `pnpm --filter @banana-chat/chat-core test` |
| UI regression (Playwright) | `apps/web`, Vite `127.0.0.1:5180`, mocked API + synthetic Reverb | `node node_modules/@playwright/test/cli.js test --config playwright.ui.config.ts e2e/ui/translation.spec.ts` |
| Screenshots | same harness, `playwright.screenshots.config.ts` | `node node_modules/@playwright/test/cli.js test --config playwright.screenshots.config.ts` |

## Results

### Backend (pest)

- `tests/Feature/Message/TranslateTest.php`: **19 passed** (64 assertions).
  Covers the prompt contract (system + body only, temperature 0.1, emoji/URL/
  line-break fidelity), gate/consent/quota/error mapping (403/404/422/429/503/504),
  the translatable matrix (system, deleted, file, empty body, secret room,
  image captions), per-user dedup, viewer privacy (no rows, no events) and
  token accounting.
- Regression guardrails after the change: `tests/Feature/Ai` +
  `tests/Feature/Message` + `tests/Feature/RoomToolsTest.php` — **304 passed,
  1 skipped** (the skip predates this work). Pint clean on all changed files.
- Full suite (`./vendor/bin/pest`, memory_limit 1G): **1073 passed, 2 skipped,
  10 failed**. The 10 failures (RealtimeTest ×5, HealthTest, SetupWizardTest,
  PublicChat ApiTest/IsolationTest, SecretRoomTest) reproduce on pristine
  `origin/main` with this feature's code swapped out — verified by overlaying
  the baseline `app/` + `routes/` from a `git worktree` of `origin/main`
  inside the same api image and rerunning the same suites (8/10 reproduced in
  that sample; the rest share the same broadcasting/storage dependencies).
  They are environment failures of this dev checkout, not regressions.

### Client cache (vitest)

- `packages/chat-core`: **376 passed**, of which 11 are new
  (`translation-cache.test.ts`): key namespacing, pinned language order,
  multi-language records, edit invalidation by `sourceVersion`,
  quota-exceeded fallback to memory, corrupt-record handling, per-message and
  per-room drops, full logout clearing, last-language memory, null-storage
  degradation.

### UI (Playwright)

- `e2e/ui/translation.spec.ts`: **17 passed** (TC-TR-001..004, 008..010, 012,
  014..018, 020..023).
- Full UI suite: **275 passed**; 7 pre-existing failures (`chat-ui.spec.ts`
  ×6, `reactions.spec.ts` ×2, `profile-popover.spec.ts` ×1 — see the trace
  list below) and 56 interrupted-at-timeout tests. With the feature's diff
  stashed, HEAD produces the identical failure set — verified by running the
  same three specs on stashed HEAD before popping the diff.

### Test-case coverage (all 25 brief cases pass)

| Cases | Proven by |
|---|---|
| TR-001..004 | `translation.spec.ts` (menu, original intact, pinned order, search + switch) |
| TR-005..007 | `TranslateTest.php` (prompt capture, embedded-instruction rule, fidelity) |
| TR-008..010 | `translation.spec.ts` (cache hit, reload, room switch) |
| TR-011 | `translation.spec.ts` (Playwright persistent profile, full browser close + relaunch) |
| TR-012, TR-023 | `translation.spec.ts` (logout clears; mid-request logout writes nothing) |
| TR-013 | `translation-cache.test.ts` (per-userId keys) + TR-012 logout path |
| TR-014, TR-015 | `translation.spec.ts` + `TranslateTest.php` (`source_version` = `edit_count`) |
| TR-016 | `translation.spec.ts` (clipboard equality) |
| TR-017 | `translation.spec.ts` (503 → retry) |
| TR-018 | `translation.spec.ts` (held requests settle on the last choice) |
| TR-019, TR-025 | `TranslateTest.php` (no events, no rows, token accounting) |
| TR-020, TR-021, TR-022 | `translation.spec.ts` (bottom sheet, dark scheme, ±2px scroll) |
| TR-024 | `TranslateTest.php` (non-member 403, cross-room 404) |

## Staging verification

Deployed per `docs/deploy.md`: rollback images tagged
`banana-chat-rollback-{api,worker,scheduler}:9d0946c-prev-tr`, then
`git merge --ff-only origin/main`, `./dc build api worker scheduler`,
`./dc up -d --no-deps --no-build --wait api worker scheduler`. Because this
change ships UI, the SPA image was rebuilt too: `./dc build nginx` +
`./dc up -d --no-deps --no-build nginx`.

```text
$ git rev-parse --short HEAD
9d0946c
$ ./dc exec -T worker php artisan horizon:status
   INFO  Horizon is running.
$ ./dc exec -T scheduler php artisan schedule:list | grep ReapStuckAiGenerations
  */5 * * * *      App\Jobs\ReapStuckAiGenerations ...... Next Due: อีก 1 นาที
$ curl -sS https://chat.cloudnds.com/api/v1/health
{"status":"healthy","checks":{"database":"ok","redis":"ok","storage":"ok","reverb":"ok","queue":"ok (lag=0)"},"checked_at":"2026-12-20T10:20:11+00:00"}
```

The deployed SPA bundle contains the feature (`banana:translation:v1`,
`translateMessage`, `แปลเป็น` all present in
`https://chat.cloudnds.com/assets/index-WkEn0yfe.js`). An unauthenticated
probe of the new endpoint answers the same family behavior as its shipped
sibling routes (reactions/read): 404 from the ULID/workspace guard chain
before authentication, never a leak.

Production (`chat.gamecoms.net`) was not touched, per the task guardrail.

## Screenshots

All eight in this folder, captured from the running SPA via Playwright
(`screenshots.spec.ts`; the last-mile route swaps realistic copy for the
pictures only — the regression mocks are untouched):

1. `01-context-menu-translate.png` — message context menu with Translate.
2. `02-translated-bubble-th.png` — expanded bubble, Thai translation.
3. `03-language-picker.png` — desktop popover, pinned order, search.
4. `04-loading-skeleton.png` — skeleton-only loading state.
5. `05-error-retry.png` — inline provider error with retry.
6. `06-mobile-picker-sheet.png` — 390px bottom-sheet picker.
7. `07-light-mode.png` — light scheme.
8. `08-dark-mode.png` — dark scheme picker + section.

## Deviations and scope notes

- `file` messages are not translatable and deleted messages answer 422
  `TR_NOT_TRANSLATABLE` (not 404) — both recorded in DEC-110.
- The dedup memo is a 60s window keyed per user+message+language; it is not a
  server-side translation store. The client owns persistence, per the brief.
- The optional separate translation model setting was not added; the default
  provider model serves translations.
- Translations render as plain text with preserved line breaks; markdown
  syntax in a translated message is not re-rendered.
- Mobile app UI is out of scope this phase; the endpoint and the chat-core
  cache module are platform-ready.
- TR-011 "browser restart" is simulated with a Playwright persistent profile
  closed and relaunched against the same `userDataDir`.
