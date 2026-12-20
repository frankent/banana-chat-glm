# AI chat regression test report

Application revision: `04819ec`.

## Production smoke test

Deployed on 2026-12-20. Docker reported `api`, `worker`, and `scheduler` healthy. Horizon reported that it was running, and `schedule:list` showed `ReapStuckAiGenerations` scheduled every five minutes.

At 04:29:56 UTC, Playwright opened `https://chat.gamecoms.net/` and found the login form. The homepage and `/api/v1/health` returned HTTP 200. Health reported database, Redis, storage, and Reverb healthy, with queue lag at zero.

[Production login screenshot](production-login.png). The production browser check stopped at login. The Direct Chat and Group Chat checks below ran in the isolated test environment.

Rollback images are retained on the production host as `banana-chat-rollback-api:92548ad`, `banana-chat-rollback-worker:92548ad`, and `banana-chat-rollback-scheduler:92548ad`.

## API regression tests

| Area | Result | Evidence |
|---|---|---|
| Direct AI Assistant and generation recovery | 7 passed, 33 assertions | TC-AI-126 through TC-AI-130 and two provider-request snapshots. |
| Full AI feature and domain suites | 95 passed, 1 skipped, 398 assertions | Includes the Direct Chat checks above. The existing fixture-gated case was skipped. |
| Group `@ai` | 16 passed, 153 assertions | Mention gating, busy-room context, streaming, and summary behavior. |

The Direct Chat tests verify that old questions with failed or empty cancelled replies are left out of the prompt. Answered exchanges, partial replies with content, and the current question remain available to the model. The recovery tests verify that stale generations are released and a delayed job cannot restart one already marked failed.

The Group Chat tests verify that ordinary room messages do not trigger the bot, and that a busy room sends earlier messages as background with only the active mention in the `user` turn.

These tests ran against an isolated PostgreSQL test database and used simulated provider responses. They verify the request sent to the model and application behavior. They do not measure the quality of a live model's answer.

Pint passed on all seven PHP files changed by the release.

### Test selectors

Use the test database, a dedicated Redis instance, `QUEUE_CONNECTION=sync`, `CACHE_STORE=array`, and `BROADCAST_CONNECTION=null`.

```sh
./vendor/bin/pest tests/Feature/Ai tests/Unit/AiDomainTest.php
./vendor/bin/pest tests/Feature/RoomToolsTest.php --filter 'TC-AI|room bot|mention|summary'
```
