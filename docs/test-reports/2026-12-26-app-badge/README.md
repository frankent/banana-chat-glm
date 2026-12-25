# App icon unread badge — test report (2026-12-26)

FR-NOTI-007 / DEC-113. An installed web app (Safari "Add to Dock", Chrome/Edge
install) shows the cross-workspace unread total on its icon through the Badging
API. The badge clears at zero, on logout and under privacy mode. Web only: no
API, schema or push payload change. It updates only while the app is running.

## Results

| Check | Result |
|---|---|
| chat-core Vitest (includes TC-NOTI-066) | 390 passed |
| `apps/web` typecheck, oxlint on changed files, production build | passed |
| `app-badge.spec.ts` (TC-NOTI-067) | 2 passed |
| Full Playwright UI suite | 351 passed, 8 failed, 1 skipped, 56 did not run |

The same spec files were rerun without this change: 8 failures and 56 not run
there too. Seven failures are identical. The eighth differs: TC-TR-022 failed on
the branch run and TC-UI-007 on the baseline run. TC-TR-022 is flaky either way
(8 repeats: 2 failed with the change, 1 failed without).

## Screenshots

Headless Linux Chromium has no Dock, so **no screenshot shows the badge on an
icon**. TC-NOTI-067 records the `setAppBadge` / `clearAppBadge` calls instead.
The Dock icon itself has not been checked on a Mac.

| File | State | Badge call asserted |
|---|---|---|
| `01-unread-7.png` | unread total 7 | `setAppBadge(7)`, then 12 after a realtime event |
| `02-all-read.png` | everything read | `clearAppBadge()` |
| `03-privacy-mode.png` | privacy mode enabled | `clearAppBadge()` |

## Manual check on a Mac

1. Safari: File → Add to Dock, open the app, allow notifications.
   Chrome/Edge: Install Banana Chat.
2. Have another user send a message while the app is in the background.
3. The Dock icon shows the count; reading the message clears it.

## Deploy record

- **Staging** (`chat.cloudnds.com`): deployed at `9f116ef`, `nginx` only.
  Health ok, home 200, WebSocket 101, served bundle contains `setAppBadge`,
  Reverb and Firebase build settings unchanged. Rollback image:
  `banana-chat-rollback-nginx:1ff7d81`.
- **Production** (`chat.gamecoms.net`): not yet deployed (SSH needs a password).
