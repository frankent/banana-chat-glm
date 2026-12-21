# Permanent meeting links — test report (2026-12-21)

Feature: permanent ("never expires") public meeting links (FR-MEET-001 / DEC-112).
All commits pushed to origin/main. Staging deployed and verified 2026-12-21
(migration applied, expiry route live, feature markers in the served bundle).
Production deploy pending approval.

## What shipped

`meetings.expires_at` is nullable; NULL means the link never expires. Creation
accepts `expires_in_hours: null` (an absent key keeps the 168h default), and the
owner can change expiry afterwards via `PUT /api/v1/meetings/{id}/expiry`
(convert to permanent, shorten, or revive an unended meeting; 409 once ended).
`MeetingService::available()` stays the single availability predicate;
`ReconcileMeetings` is unchanged. Shared types `PublicMeeting` / `MeetingLobby`
carry `expires_at: string | null`; the api-client gains `updateMeetingExpiry`.
Web: the create form offers "∞ Never expires", meeting cards treat a null
expiry as permanent ("Never expires") and offer an owner select to change the
expiration; the chat meeting card renders `chat.meetingCardNever` ("No
expiration" / "ไม่หมดอายุ") for permanent lobbies.

## Environments

| Layer | Where | Command |
|---|---|---|
| Backend feature tests (pest) | docker compose `api` service, pgsql test DB | `docker compose -f infra/docker-compose.yml run --rm --no-deps -e QUEUE_CONNECTION=sync -e DB_DATABASE=orgchat_test -e CACHE_STORE=array -e BROADCAST_CONNECTION=null -e REDIS_HOST=banana-test-redis -e REDIS_PORT=6379 api ./vendor/bin/pest tests/Feature/Meeting` |
| Web UI regression + evidence (Playwright) | `apps/web`, Vite `127.0.0.1:5180`, mocked API + synthetic Reverb | `PLAYWRIGHT_CHROMIUM_EXECUTABLE_PATH=$HOME/.cache/ms-playwright/chromium-1255/chrome-linux64/chrome node node_modules/@playwright/test/cli.js test --config playwright.ui.config.ts meeting-expiry.spec.ts meeting-expiry-shots.spec.ts` |
| Typecheck | `packages/shared`, `packages/api-client`, `apps/web` | `npm run typecheck` |

## Results

- Backend: **18 passed (145 assertions)** — the 14 pre-existing meeting tests
  plus **4 new**: TC-MEET-013 (null accepted, absent key = 168h default,
  invalid hours → 422), TC-MEET-014 (permanent link joinable a year later;
  `ReconcileMeetings` leaves it alone), TC-MEET-015 (owner converts to
  permanent / shortens / revives; ended → 409, other user → 404, missing or
  invalid → 422), TC-MEET-016 (null expiry reported in list/create summaries
  and the lobby, key present as JSON null).
- Web UI: **12 passed** — `meeting-expiry.spec.ts` 6 (TC-MEET-WEB-001..006:
  create form default + null body; permanent/expired/ended card affordances;
  convert-to-permanent PUT; shorten PUT; failure alert + select reset;
  permanent lobby card label) and `meeting-expiry-shots.spec.ts` 6 evidence
  shots below.
- Regression check: `link-cards.spec.ts` **31 passed** after the
  `MeetingLinkCard` change (the suite that covers meeting cards in chat). In
  one full-suite run `TC-WEB-LINK-002b` timed out waiting for the chat header
  ("มินตรา"); it passed on isolated rerun and is unrelated to this feature (a
  flake, not a regression).
- Typecheck: `packages/shared`, `packages/api-client` and `apps/web` clean.
  (`packages/api-client` has one pre-existing error in `public-chat.test.ts`
  about `PublicChatVisitorRoom.kind`, reproduced on a clean tree via
  `git stash` — unrelated, untouched.)
- Known pre-existing failures, not fixed here per instructions: the 7 stable
  full-suite UI failures and the Board edit-drawer fixture gap documented in
  `docs/test-reports/2026-12-20-drag-drop-upload/README.md`.

## Screenshots (this directory)

| File | Shows |
|---|---|
| `01-create-form-never-option.png` | Create form with "∞ Never expires" selected |
| `02-meeting-list-states.png` | Meeting list: permanent ("Never expires" + link), expired ("Expired", revive select only), ended ("Ended", no controls) |
| `03-expired-card-revive.png` | Expired card close-up — no link/actions, expiry select still offered (revive) |
| `04-expiry-update-failure.png` | Failing PUT (409): error alert, select reset to placeholder |
| `05-meeting-card-never.png` | Chat meeting card for a null-expiry lobby: "ไม่หมดอายุ", no date |
| `06-meetings-mobile.png` | Meetings page at 390×844 |

## Rollback caveat

Rolling the api image back to pre-DEC-112 while permanent rows
(`expires_at IS NULL`) exist makes the old `available()` call
`null->isFuture()` — lobby/join 500 on those meetings (ReconcileMeetings
survives; it catches per-meeting Throwables and only logs). A complete
rollback is: backfill (`UPDATE meetings SET expires_at = created_at +
interval '168 hours' WHERE expires_at IS NULL`), then
`php artisan migrate:rollback --step=1`, then restore the saved image.

## Notes / deviations

- The migration uses raw `ALTER TABLE ... DROP NOT NULL` / `SET NOT NULL` DDL
  following the `2026_09_16_000004` precedent (catalog-only on PG; the
  precedent file documents why `->change()` is avoided for nullability).
  `down()` deliberately fails loudly rather than fabricating expiries for
  permanent rows (DEC-112).
- `create()` distinguishes explicit null from an absent key with
  `array_key_exists` — a plain `?? 168` would conflate "make it permanent"
  with "use the default".
- The new endpoint is API-165 in `openapi.yaml` and `PRODUCT_SPEC.md` (the
  API-160..164 sequence has gaps; 165 is the next free number).
- `expiry()` mutates with the same owner scope as `end()` and does not exclude
  room-linked meetings that `index()` hides. Intended: the list exclusion is
  presentation (the room UI surfaces those meetings), and `end()` already
  mutates them. Effects are bounded and reversible — permanent is harmless (the
  room lifecycle dominates room access), shortening below the room expiry
  yields the same `meetingOrFail` 404 any expired meeting would.
- Tests avoid `expectCarbon` (the installed pest-plugin-laravel only registers
  `toBeCollection`) and do not assert exact date strings: feature tests do not
  freeze time, so date equality uses a <5s tolerance. Post-`travel()` checks
  run over unauthenticated public routes because the 60-minute access token
  expires first.