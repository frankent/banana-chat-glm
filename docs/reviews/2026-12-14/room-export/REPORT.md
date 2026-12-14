# FR-REXT Room Export — Test Report

**วันที่:** 2026-12-14 · **Feature:** Room Export (read-only message API + per-room bearer tokens)
**Spec:** PRODUCT_SPEC §5.19 (FR-REXT-001..006), DEC-107, API-247..250 · **openapi:** 1.2.0
**Code:** commit `80d4e7d` (+ test fix `0fefb8e`) · **Version:** 1.22.0

---

## 1. สรุปผล (Verdict: PASS)

| ชุด | ผล |
|---|---|
| Pest — TC-REXT-001..055 (TokenManagement + Read + Admin) | **38/38 ผ่าน** · 307 assertions |
| Pest — full suite | **1054 passed · 0 failed · 2 skipped** (skip เดิมบน main) · 6089 assertions |
| Live API E2E (HTTP จริง ผ่าน `artisan serve` + postgres + redis + reverb) | **21/21 steps ตรงคาด** |
| Filament UI E2E (headless Chromium + playwright) | **8 screenshots · flow จบครบ** issue → read → revoke |
| Verification สุดท้าย (token ที่ Filament ออก+revoke → API) | **401 `REXT_TOKEN_INVALID`** · token อื่นที่ยัง active → **200** |

ไม่มีข้อค้นพบที่ชี้ไปที่ code ของ FR-REXT — ที่เจอทั้งหมดเป็น harness/environment (§9) และ test แดงเดิมบน main 1 ตัว (`TC-NOTI-026`, แก้อีก commit `0fefb8e`)

## 2. Environment & harness

| ส่วน | รายละเอียด |
|---|---|
| API | `php -S 127.0.0.1:8000` (container `banana-api-demo`, **16 workers** — ดู §9) |
| Browser proxy | `python3 rext-proxy.py` @ `127.0.0.1:8001` — buffering proxy คั่นหน้า `php -S` (ดู §9) |
| Postgres | dev `banana-chat-postgres-1` @ :5433 (db `orgchat`) |
| Redis | `banana-redis-test` @ :6380 (ตรงกับ `.env`) |
| Reverb | `banana-reverb-test` @ :8088 (suite ต้องมี — phpunit.xml pin `BROADCAST_CONNECTION=reverb`) |
| ข้อมูล demo | `rext-demo-seed.php` — ws `acme`, ห้อง Engineering (5 ข้อความ) + Design (1 ข้อความ), ผู้ใช้ tony/somchai/root |
| Browser | headless Chromium (playwright-core, cache `~/.cache/ms-playwright/chromium-1255`) |

## 3. Live API E2E — matrix

รันด้วย `run-e2e.sh` (ทุก step เก็บ status+body ไว้ใน `responses/`) — room = Engineering, roomB = Design:

| Step | Endpoint / เงื่อนไข | คาด | ได้ |
|---|---|---|---|
| E01 | `GET /health` | 503* | 503 |
| E03 | `POST /rooms/{room}/export-tokens` (tony, room admin) — API-249 | 201 + plaintext ครั้งเดียว | 201 |
| E05 | `GET /export/rooms/{room}/messages` (default) — API-247 | 200 latest page asc | 200 |
| E06 | `?after_seq=3` (catch-up poll) | 200 | 200 |
| E07 | `?before_seq=4` (page backwards) | 200 | 200 |
| E08 | `?limit=2` | 200 | 200 |
| E08b | `?limit=101` | 422 validation | 422 |
| E09 | ไม่มี bearer | 401 `REXT_TOKEN_INVALID` | 401 |
| E10 | bearer ผิดรูป `rex_short` | 401 `REXT_TOKEN_INVALID` | 401 |
| E11 | bearer ถูก รูปแต่ไม่รู้จัก (no oracle) | 401 `REXT_TOKEN_INVALID` | 401 |
| E12a | ออก token ของห้อง Design | 201 | 201 |
| E12 | token Design บน path Engineering | 403 `REXT_ROOM_MISMATCH` | 403 |
| E13 | token Design บน path ของมันเอง | 200 | 200 |
| E14 | room ULID ไม่รู้จัก | 404 `NOT_FOUND` | 404 |
| E15 | token หมดอายุ | 401 `REXT_TOKEN_EXPIRED` + `details.expires_at` | 401 |
| E16 | somchai (plain member) ออก token | 403 `ROOM_FORBIDDEN` | 403 |
| E17 | `GET /rooms/{room}/export-tokens` — API-248 (masked `****118d`) | 200 | 200 |
| E18 | `DELETE .../export-tokens/{id}` — API-250 | 204 | 204 |
| E19 | revoked token อ่าน | 401 **code เดียวกับ unknown** (no oracle) | 401 |
| E20 | revoke ซ้ำ (idempotent) | 204 | 204 |
| E21 | audit rows | ดู §4 | 8 แถว |

\* E01 = storage probe error เพราะ dev ไม่มี MinIO — ไม่กระทบ export (health ของ production probe disk `local`)
E16 ใน `matrix.txt` แสดง `403000` — artifact ของ `curl -w` เขียนสองรอบ; body ใน `E16.json` เป็น `ROOM_FORBIDDEN` จริง

## 4. Audit log (E21 — `responses/E21-audit.txt`)

| action | actor | context |
|---|---|---|
| `room_export.token_issued` | user (tony) | `{"name":"e2e summarizer"}` |
| `room_export.messages_read` ×5 | **system** | `{"count":N,"first_seq":…,"last_seq":…,"token_name":"…"}` — ต่อ 1 แถว/ sweep สำเร็จ |
| `room_export.token_issued` | user | `{"name":"design digest"}` |
| `room_export.token_revoked` | user | — |

ตรง spec: failed reads **ไม่** audit · ไม่มี plaintext/hash ใน context · `messages_read` คือ source of truth ของ usage (ไม่มี `use_count`)

## 5. Filament UI flow (screenshots/)

รันด้วย `run-filament-shots.mjs` (headless Chromium, login = `root` system admin):

| ไฟล์ | เนื้อหา |
|---|---|
| `01-login.png` | หน้า login ของ panel (`/admin`) |
| `02-list.png` | รายการ token 4 แถว — **masked** `****118d` ฯลฯ, state Revoked/active, ปุ่ม Revoke+Rotate เฉพาะแถวที่ยังไม่ถูก revoke, column ปิดท้ายแบบ toggleable |
| `03-create-modal.png` | Modal "ออก Room export token" — select ห้อง (choices.js, option `room · workspace`), ชื่อ, หมดอายุ (เว้นว่างได้) |
| `04-create-filled.png` | เลือก `Engineering · Acme Corporation` + ชื่อ "filament proof token" |
| `05-notification.png` | **One-time persistent notification** — plaintext `rex_0716a0af…` (+`token.txt`) พร้อม usage: endpoint, `Authorization: Bearer`, คำเตือน server-side only — แสดงครั้งเดียวเท่านั้น |
| `06-list-after-issue.png` | 5 แถว — token ใหม่ active |
| `07-revoke-confirm.png` | Confirm modal — คำอธิบาย: อ่านไม่ได้อีกทันที (401 `REXT_TOKEN_INVALID`), audit remains, ห้องไม่ถูกปิด |
| `08-revoked.png` | แถวเปลี่ยนเป็น **Revoked** (ปุ่ม action หาย) |

**เพิ่มภายหลัง (งานเอกสาร FR-ADM-017 — integration docs + admin guide page):**

| ไฟล์ | เนื้อหา |
|---|---|
| `09-export-guide-page.png` · `09b-export-guide-full.png` (full-page 2880×6674) | หน้าใหม่ `/admin/room-export-integration` ("Export guide", System group) — hero FR-REXT, Who reads exports, Before you start, Your first sweep, worked API-247 request/response, cursors table, common errors, downloads (guide + OpenAPI) |
| `10-public-chat-sibling-link.png` | sibling cross-link ที่เพิ่มในหน้า Public Chat guide ("Room Export … see the *Export guide* page in this same menu") |

รันด้วย `run-guide-shots.mjs` (login root ผ่าน proxy :8001 → waits ข้อความ hero จริงก่อน capture — ไม่ใช่อะไรที่ render ไม่ขึ้น)

## 6. Verification สุดท้าย (Filament → API)

token ที่ออกผ่าน Filament แล้ว revoke ผ่าน Filament (`token.txt`):

```
GET /api/v1/export/rooms/{Engineering}/messages  Bearer rex_0716a0af…
→ 401 REXT_TOKEN_INVALID          (final-revoked-token-read.json)
```

token design digest (ออกผ่าน API, ยัง active):

```
GET /api/v1/export/rooms/{Design}/messages  Bearer <E12a plaintext>
→ 200 · 1 message · room "Design"  (final-design-token-read.json)
```

Revoke มีผลทันที + audit row ของ sweep สำเร็จก่อนหน้านั้นยังอยู่ — ครบตาม FR-REXT-004/006

## 7. Automated tests

```
# feature
php -d memory_limit=1G ./vendor/bin/pest --filter '/TC-REXT/'   → 38 passed (307 assertions)
# full suite (ต้องเปิด reverb :8088 + redis :6380 ก่อน — §9)
php -d memory_limit=1G ./vendor/bin/pest                          → 1054 passed, 0 failed, 2 skipped
```

- `tests/Feature/RoomExport/` — TokenManagementTest (12) + ReadTest (20) + AdminTest (6)
- `TC-NOTI-026` แดงบน main ตั้งแต่ `0eb24aa` (2026-09-18: sound moved to payload แต่เทสต์ไม่อัปเดต) — พิสูจน์ด้วย `git stash` ว่า fail เหมือนกันบน checkout สะอาด → แก้ใน `0fefb8e`
- Pint: ไฟล์ของ feature clean ทั้งหมด (dirt เดิมบน main อีก 10 ไฟล์ — นอก scope)

## 8. Reproduce

```bash
# 1) seed ข้อมูล demo (ไฟล์นี้อยู่ในโฟลเดอร์เดียวกัน — mount repo แล้ว require แบบ absolute)
docker run --rm --network host -v ~/trycatch/banana-chat-glm:/work -w /work/apps/api \
  banana-api-dev:latest php artisan tinker \
  --execute="require '/work/docs/reviews/2026-12-14/room-export/rext-demo-seed.php';"

# 2) API server (16 workers — ต้องรันจาก public/)
docker run -d --name banana-api-demo --network host -e PHP_CLI_SERVER_WORKERS=16 \
  -v ~/trycatch/banana-chat-glm:/work -w /work/apps/api/public banana-api-dev:latest \
  sh -c 'exec php -S 127.0.0.1:8000 ../vendor/laravel/framework/src/Illuminate/Foundation/resources/server.php'

# 3) API E2E (ต้องการ redis/reverb สำหรับ broadcast — seed/verify ใช้ tinker ใน container เดียวกัน)
REPO=~/trycatch/banana-chat-glm IMG=banana-api-dev:latest \
  bash docs/reviews/2026-12-14/room-export/run-e2e.sh docs/reviews/2026-12-14/room-export

# 4) Filament screenshots (proxy คั่น + playwright headless)
python3 docs/reviews/2026-12-14/room-export/rext-proxy.py &     # :8001 → :8000
node docs/reviews/2026-12-14/room-export/run-filament-shots.mjs screenshots/
```

## 9. สิ่งที่เจอระหว่างทดสอบ (harness — ไม่ใช่ feature)

1. **Full suite ต้องมี Reverb + Redis สด** — `phpunit.xml` pin `BROADCAST_CONNECTION=reverb`; broadcast ยิง Pusher HTTP inline (QUEUE=sync) → ไม่มี Reverb = 292 tests ตายด้วย `BroadcastException`; `.env` ชี้ redis :6380 → AI/Push/Health ตายถ้า redis ไม่ตรง port (CI ก็รัน reverb + redis ใน job เดียวกัน)
2. **`php artisan serve` = 1 worker** — `PHP_CLI_SERVER_WORKERS` ไม่ผ่าน Process ของ artisan → Filament asset/health poll คันกันจน timeout; แก้ด้วยเรียก `php -S` ตรง + env
3. **`php -S` ต้องรันจาก `public/`** — `server.php` ใช้ `getcwd()` เป็น docroot (artisan serve set ให้); เรียกจาก root = `index.php` not found → หน้าว่าง
4. **Browser layer ของ desktop App 502 สุ่ม** — `php -S` ตอบ `Connection: close` ทุก request → connection pool ที่ reuse ตายแล้วได้ 502 ไม่ถึง server; และ asset URL ที่ Laravel build จาก Host header ต้องไม่หลุดไป port อื่น → วาง `rext-proxy.py` คั่น (Host passthrough + keep-alive + asset cache) และถ่ายงานเป็น playwright headless ที่คุยตรง
5. **`#data.login` ใน CSS selector** — จุดใน ID = class selector; playwright ต้อง escape `#data\.login`

## 10. Manifest

```
docs/reviews/2026-12-14/room-export/
├── REPORT.md                      ← ไฟล์นี้
├── matrix.txt                     ← ผลรัน E01–E21 (ดิบ)
├── run-e2e.sh                     ← สคริปต์ API E2E (curl + tinker)
├── run-filament-shots.mjs         ← สคริปต์ Filament E2E (playwright headless)
├── run-guide-shots.mjs            ← สคริปต์ screenshot หน้า Export guide (FR-ADM-017)
├── rext-demo-seed.php             ← seed ข้อมูล demo (tinker)
├── rext-proxy.py                  ← buffering proxy :8001 → :8000 (§9.4)
├── token.txt                      ← plaintext ของ Filament proof token (ตอนนั้น active; ตอนอ่าน report = revoked)
├── final-revoked-token-read.json  ← 401 REXT_TOKEN_INVALID (§6)
├── final-design-token-read.json   ← 200 + messages (§6)
├── responses/                     ← body ดิบของทุก step E01–E21
└── screenshots/01..10*.png        ← Filament flow + หน้า guide ใหม่ (§5)
```

**Cleanup harness:** `docker rm -f banana-api-demo banana-reverb-test banana-redis-test` + `kill $(cat /tmp/opencode/rext-proxy.pid)`