# PRODUCT_SPEC.md — Internal Workspace Chat (codename: `orgchat`)

| Field | Value |
|---|---|
| Version | 1.1.0-draft |
| Status | Draft → รอ PO approve |
| Date | 2026-09-06 |
| Owner | Tony (Tech Lead) |
| Audience | PO, Platform/Backend, Web, Mobile, DevOps, QA, AI coding agents |
| Source of truth | ไฟล์นี้ + `openapi.yaml` (สร้างจาก Section 8) |

## สารบัญ
0. วิธีใช้เอกสารนี้ (Human + AI) · 1. Problem/Goals/Non-Goals · 2. Personas & User Stories · 3. Architecture · 4. Data Model · 5. Functional Requirements (AUTH, WS, ROOM, PROF, MSG, MEDIA, READ, RT, NOTI, SRCH, ADM, OFF, I18N, **AI**) · 6. Permission Matrix · 7. API Conventions · 8. API Endpoints · 9. Realtime Events · 10. Push Payloads · 11. NFR · 12. Testing Strategy & Test Catalog · 13. Work Breakdown per Platform · 14. Phases & DoD · 15. Decision Log · 16. Changelog · 17. Open Questions & Risks · Appendix A Env · B AI Workflow · C Parking Lot

---

## 0. วิธีใช้เอกสารนี้ (Human + AI)

เอกสารนี้ออกแบบให้ **คนและ AI agent อ่านแล้วทำงานต่อกันได้** โดยไม่ต้องถามซ้ำ กติกา:

1. **ทุก requirement มี ID** และ ID นั้นต้องปรากฏใน code (commit message, PR title, test name) เพื่อ trace ได้
   - `FR-<MODULE>-<nnn>` = Functional Requirement (เช่น `FR-MSG-003`)
   - `NFR-<nnn>` = Non-functional Requirement
   - `API-<nnn>` = REST endpoint
   - `EVT-<nnn>` = Realtime event
   - `TC-<MODULE>-<nnn>` = Test case (map กลับไป FR)
   - `TASK-<PLATFORM>-<nnn>` = งานใน work breakdown (BE/WEB/MOB/ADM/INF/QA)
   - `DEC-<nnn>` = Decision record (Section 15)
   - `OQ-<nnn>` = Open question
2. **Priority**: `P0` = ไม่มีไม่ปล่อย, `P1` = fast-follow หลัง MVP, `P2` = ออกแบบเผื่อไว้ ยังไม่ทำ
3. **Phase**: `PH1` MVP (web + text), `PH2` media + edit/delete + push, `PH3` mobile, `PH4` search/quality-of-life
4. **Acceptance Criteria (AC)** เขียนแบบ Given/When/Then หรือ checklist — ทุกข้อต้องมี test อย่างน้อย 1 ตัว
5. **เมื่อ AI agent ได้รับงาน `TASK-BE-012`** ให้ทำตามลำดับ: อ่าน FR ที่อ้างถึง → อ่าน API/EVT ที่เกี่ยว → implement → เขียน TC ที่ระบุใน Section 12 → อัปเดต Section 16 (Changelog) → ถ้าต้องตัดสินใจนอกเหนือ spec ให้เพิ่ม `DEC-xxx` ห้ามเดาเงียบ ๆ
6. **ห้ามแก้พฤติกรรมที่ spec ระบุ** โดยไม่เพิ่ม DEC + แจ้ง PO; ถ้าพบ spec ขัดแย้งกันเอง ให้ยึด Section ที่เลขน้อยกว่า และเปิด OQ
7. คำที่ต้องใช้ให้ตรง: **workspace** (ไม่ใช่ team/org), **room** (ไม่ใช่ channel), **member**, **attachment**, **AI conversation** (บทสนทนากับ AI — คนละอย่างกับ room), **memory** (ข้อเท็จจริงที่ AI จำเกี่ยวกับผู้ใช้)
8. เอกสารนี้ใช้ร่วมกับ `PRODUCT_SPEC_RULES.md` (ไฟล์ rules ที่ Tony ใช้ใน repo อื่น) ได้ทันที — วางไฟล์นี้ที่ root repo และอ้างจาก `CLAUDE.md` / `AGENTS.md`

---

## 1. Problem Statement, Goals, Non-Goals

### 1.1 Problem
องค์กรต้องการระบบแชทภายในที่ **ควบคุมข้อมูลได้ 100%** (self-host), ผู้ใช้ถูกสร้างและกำกับโดยแอดมินเท่านั้น, แยกกลุ่มผู้ใช้เป็น workspace (เช่น แยกตามบริษัทในเครือ/แผนก/โครงการ) และใช้ได้ทั้ง web, Android, iOS การใช้ Slack/LINE/Teams มีปัญหาเรื่องข้อมูลอยู่บน cloud ภายนอก, ค่าใช้จ่ายต่อหัว และควบคุมบัญชีไม่ได้

### 1.2 Goals (วัดผลได้)
| # | Goal | Metric | Target (90 วันหลัง launch) |
|---|---|---|---|
| G1 | ทดแทนเครื่องมือแชทภายนอกสำหรับงานภายใน | % ผู้ใช้ที่ login ≥ 3 วัน/สัปดาห์ | ≥ 70% ของบัญชีที่ active |
| G2 | ข้อความถึงเร็วเหมือน chat ทั่วไป | p95 latency ส่ง→ผู้รับเห็น (online) | ≤ 500 ms |
| G3 | ไม่มีข้อความหาย | อัตราข้อความที่ส่งสำเร็จแต่ไม่ถูกบันทึก | 0 |
| G4 | แอดมินจัดการบัญชีได้เอง | เวลาสร้างบัญชี + assign workspace | ≤ 1 นาที/คน |
| G5 | ระบบเสถียร | Uptime (ไม่นับ maintenance window) | ≥ 99.5% |
| G6 | AI Assistant ถูกใช้เป็นเครื่องมือทำงานจริง | % ผู้ใช้ active ที่ใช้ AI ≥ 1 ครั้ง/สัปดาห์ | ≥ 40% |

### 1.3 Non-Goals (ไม่ทำใน v1 — และเหตุผล)
| # | ไม่ทำ | เหตุผล |
|---|---|---|
| NG1 | Superseded by DEC-052 | User requested room voice/video calls; FR-CALL below defines the new scope. |
| NG2 | End-to-end encryption | ขัดกับ requirement ให้แอดมินกำกับ/ค้นหา/retention; ใช้ encryption at rest + TLS แทน |
| NG3 | Public sign-up / SSO / OAuth — **ยกเว้น owner/admin invite QR แบบใช้ครั้งเดียว (DEC-081)** | requirement ระบุ username+password ที่แอดมินสร้างเท่านั้น (ออกแบบ `auth_provider` เผื่อ SSO ใน P2); ข้อยกเว้นเดียวคือบัญชีที่สร้างผ่าน invite token ที่ owner/admin ของ workspace หนึ่งออกให้โดยเจตนา ใช้ได้ครั้งเดียว หมดอายุใน 24 ชม. — ไม่มีหน้า/ปุ่ม "สมัครสมาชิก" สาธารณะที่เข้าถึงได้โดยไม่มี token ที่ถูกต้อง |
| NG4 | Threads (reply แบบซ้อนเป็นกระทู้) | ใช้ reply/quote แบบ inline แทน ลดความซับซ้อน UI |
| NG5 | Guest / external user ข้าม workspace — **ยกเว้น public chat visitor ของ FR-PCHAT (DEC-060)** | ทุกคนต้องเป็น member ของ workspace เท่านั้น; ข้อยกเว้นเดียวคือ visitor ของ public support chat ที่ถือ capability link 1 ใบ เข้าถึงได้ **หนึ่ง support conversation เท่านั้น** — ไม่มี workspace identity, ไม่เป็น member, ไม่ได้ access/refresh token ของแอป, และมองห้อง/ข้อความ/สมาชิก/directory อื่นไม่ได้เลย (§5.18) |
| NG6 | Bot / Webhook / Integration API ทั่วไป — **ยกเว้น partner API ของ FR-PCHAT (DEC-061)** | P2 — ออกแบบ token type `bot` เผื่อไว้; ข้อยกเว้นเดียวคือ partner API แบบ HMAC ของ public support chat ที่ทำได้เพียง สร้าง / อ่านสถานะ (ไม่มีเนื้อหาข้อความ) / ปิด / หมุนลิงก์ ห้อง support ที่ตัวเองสร้างใน workspace ของตัวเอง — **ส่งข้อความไม่ได้ อ่าน transcript ไม่ได้ และทำแทน user คนใดไม่ได้** (§5.18) |
| NG7 | Video transcoding หลาย bitrate | v1 เก็บไฟล์ต้นฉบับ + poster frame; ถ้าไฟล์ใหญ่ให้ client บีบอัดก่อนอัปโหลด |
| NG8 | AI แปล/สรุปข้อความในห้องแชท (room) | AI Assistant v1 คุยแยกใน conversation ของตัวเอง ไม่อ่านข้อมูลห้องแชท (ไม่มี RAG/ @ai ในห้อง) — P2 |
| NG9 | Self-host LLM / fine-tuning | v1 ใช้ provider ภายนอกผ่าน OpenAI-compatible API; รองรับ self-host ที่มี API เดียวกันได้โดยไม่ต้องแก้โค้ด (DEC-021) |

### 1.4 Assumptions
- ผู้ใช้ทั้งหมด ≤ 2,000 บัญชี, concurrent ≤ 500 ในปีแรก (ออกแบบให้ scale แนวนอนได้แต่ไม่ optimize เกินจำเป็น)
- มี infra ที่ Tony ดูแลอยู่แล้ว (Docker, Coolify, nginx, Cloudflare) ใช้ต่อได้
- ทีมถนัด Laravel + React/TypeScript
- ภาษา UI: ไทย + อังกฤษ (i18n ตั้งแต่แรก, default ตาม device)

### 1.5 Glossary
| คำ | ความหมาย |
|---|---|
| **System Admin** | ผู้ดูแลระบบระดับสูงสุด เข้า Admin Panel ได้ สร้าง user/workspace ได้ทั้งหมด |
| **Workspace** | กลุ่มผู้ใช้ที่มองเห็นกันและแชทกันได้ ข้อมูลแยกขาดจาก workspace อื่น |
| **Workspace Owner / Admin / Member** | role ภายใน workspace (ดู Section 6) |
| **Room** | ห้องแชท มี 2 ชนิด: `dm` (1-1) และ `group` |
| **Room Owner / Admin / Member** | role ภายในห้อง group |
| **Message** | ข้อความ 1 รายการ อาจมี text และ/หรือ attachments |
| **Attachment** | ไฟล์ที่แนบ (image/video/file) เก็บใน object storage |
| **seq** | เลขลำดับข้อความภายในห้อง (monotonic เพิ่มทีละ 1) ใช้เรียงและ sync |
| **Device** | อุปกรณ์/browser ที่ login อยู่ 1 session = 1 device record |
| **AI Provider** | การตั้งค่าเชื่อมต่อ LLM แบบ OpenAI-compatible (base URL, key, model, window size) ที่ SA จัดการ |
| **AI Conversation** | บทสนทนาส่วนตัวระหว่างผู้ใช้กับ AI (ไม่ใช่ room, ไม่ผูก workspace) |
| **User memory** | ข้อเท็จจริงเกี่ยวกับผู้ใช้ที่ AI สกัดและเก็บถาวรเพื่อใช้ในบทสนทนาถัดไป |
| **Compaction** | การสรุปข้อความเก่าใน conversation ให้สั้นลงเพื่อไม่เกิน context window |

---

## 2. Personas & User Stories

### 2.1 Personas
| Persona | ใครบ้าง | ใช้ผ่าน |
|---|---|---|
| **System Admin (SA)** | IT/DevOps 1–3 คน | Admin Panel (web) |
| **Workspace Admin (WA)** | หัวหน้าทีม/HR ที่ SA มอบหมาย | Web/Mobile (เมนูจัดการ workspace) |
| **Member** | พนักงานทั่วไป | Web + Mobile |
| **Multi-workspace Member** | คนที่อยู่ ≥ 2 workspace (เช่น ผู้บริหาร, IT) | Web + Mobile |

### 2.2 User Stories (เรียงตามความสำคัญ)
| ID | Story | FR ที่รองรับ |
|---|---|---|
| US-01 | ในฐานะ Member ฉันต้องการ login ด้วย username/password ที่แอดมินให้ เพื่อเข้าใช้งานได้โดยไม่ต้องสมัครเอง | FR-AUTH-001..006 |
| US-02 | ในฐานะ Member ฉันต้องการเปิดห้องคุยกับเพื่อนร่วมงาน 1 คนได้ทันที เพื่อคุยงานส่วนตัว | FR-ROOM-001 |
| US-03 | ในฐานะ Member ฉันต้องการสร้างกลุ่ม ตั้งชื่อ และดึงคนเข้าได้ เพื่อประสานงานเป็นทีม | FR-ROOM-002..006 |
| US-04 | ในฐานะ Member ฉันต้องการส่งข้อความ รูป วิดีโอ ไฟล์ และเห็นว่าส่งถึงแล้ว เพื่อทำงานได้ครบวงจร | FR-MSG-001..004, FR-MEDIA-* |
| US-05 | ในฐานะ Member ฉันต้องการแก้ไข/ลบข้อความที่ส่งผิด เพื่อไม่ให้ข้อมูลผิดค้างอยู่ | FR-MSG-005..006 |
| US-06 | ในฐานะ Member ฉันต้องการได้รับแจ้งเตือนบนมือถือ/เบราว์เซอร์เมื่อมีข้อความใหม่ แต่ปิดเสียงห้องที่ไม่สำคัญได้ | FR-NOTI-* |
| US-07 | ในฐานะ Multi-workspace Member ฉันต้องการสลับ workspace ได้ในคลิกเดียว และเห็น badge ว่า workspace ไหนมีข้อความใหม่ | FR-WS-001..004 |
| US-08 | ในฐานะ Room Owner ฉันต้องการลบห้องที่ไม่ใช้แล้ว เพื่อไม่ให้รก | FR-ROOM-008 |
| US-09 | ในฐานะ SA ฉันต้องการสร้าง/ระงับบัญชี รีเซ็ตรหัสผ่าน และ assign คนเข้า workspace เพื่อควบคุมการเข้าถึง | FR-ADM-* |
| US-10 | ในฐานะ SA ฉันต้องการเห็น audit log ว่าใครทำอะไร เพื่อตรวจสอบย้อนหลังได้ | FR-ADM-008 |
| US-11 | ในฐานะ Member ฉันต้องการเปิดแอปแล้วเห็นข้อความล่าสุดทันทีแม้เน็ตช้า และข้อความที่พิมพ์ตอนออฟไลน์ถูกส่งเมื่อกลับมาออนไลน์ | FR-OFF-* |
| US-12 | ในฐานะ Member ฉันต้องการค้นหาข้อความ/ไฟล์เก่า เพื่อไม่ต้องเลื่อนหา | FR-SRCH-* |
| US-13 | ในฐานะ Member ฉันต้องการเห็นว่าใครออนไลน์และกำลังพิมพ์ เพื่อรู้ว่าจะได้รับคำตอบเร็วแค่ไหน | FR-RT-003..004 |
| US-14 | ในฐานะ Member ฉันต้องการคุย/ปรึกษา AI ได้ทุกเรื่องจากในแอปเดียวกัน โดย AI จำบริบทที่คุยไว้นาน ๆ และจำเรื่องเกี่ยวกับฉันได้ เพื่อไม่ต้องอธิบายซ้ำ | FR-AI-001..010, 017, 018 |
| US-15 | ในฐานะ Member ฉันต้องการเห็นและลบสิ่งที่ AI จำเกี่ยวกับฉันได้ เพื่อควบคุมข้อมูลส่วนตัว | FR-AI-007, 013 |
| US-16 | ในฐานะ SA ฉันต้องการตั้งค่า provider/โมเดล/คีย์ของ AI ได้เองใน admin ทดสอบการเชื่อมต่อ และเห็นการใช้งาน/ต้นทุน เพื่อควบคุมค่าใช้จ่าย | FR-AI-011, 012, 014 |

---

## 3. Architecture

### 3.1 Stack (ตัดสินใจแล้ว — ดู DEC-001..DEC-006)
| Layer | Technology | หมายเหตุ |
|---|---|---|
| API | **Laravel 12 / PHP 8.3** | REST + JSON, Sanctum-style bearer token |
| Realtime | **Laravel Reverb** (WebSocket, Pusher protocol) | client ใช้ `laravel-echo` + `pusher-js` |
| Queue / Cache / Presence | **Redis 7** | queue driver = redis, Horizon สำหรับ monitor |
| Database | **PostgreSQL 16** | ULID primary keys, FTS |
| Object Storage | **MinIO** (S3-compatible) | presigned URL, bucket versioning ปิด, lifecycle rule สำหรับ temp |
| Media processing | **ffmpeg + libvips** (ใน worker container) | thumbnail, poster frame, EXIF strip |
| Push | **FCM** (Android, Web) + **APNs** (iOS ผ่าน FCM) | ส่งจาก queue job |
| Web | **React 19 + TypeScript + Vite** | TanStack Query, Zustand, react-router, i18next |
| Mobile | **React Native (Expo SDK 52+) + TypeScript** | expo-router, expo-notifications, expo-sqlite, expo-file-system |
| Admin Panel | **Filament 3** (ใน Laravel เดียวกัน path `/admin`) | แยก guard `admin` |
| Shared code | pnpm workspace `packages/*` | api-client (gen จาก OpenAPI), types, validation (zod), i18n keys |
| Deploy | Docker Compose → **Coolify**, nginx reverse proxy, Cloudflare | ดู Section 13.6 (INF) |
| Observability | Sentry (API/Web/Mobile), Laravel Telescope (dev), Horizon, structured JSON logs, `/health` | |
| AI | **OpenAI-compatible HTTP API** (`/chat/completions` stream, `/models`) ผ่าน Laravel Http client จาก queue `ai` | provider/model/key ตั้งใน Admin (FR-AI-011); streaming ส่งต่อให้ client ผ่าน Reverb |

### 3.2 System Diagram
```mermaid
flowchart LR
  subgraph Clients
    WEB[Web App<br/>React]
    MOB[Mobile App<br/>React Native]
    ADM[Admin Panel<br/>Filament]
  end
  subgraph Edge
    CF[Cloudflare] --> NGX[nginx]
  end
  subgraph Backend
    API[Laravel API]
    RVB[Reverb WS]
    WRK[Queue Workers<br/>media / push / retention / ai]
    SCH[Scheduler]
  end
  PG[(PostgreSQL)]
  RD[(Redis)]
  S3[(MinIO)]
  FCM[FCM / APNs]
  AIP[AI Provider<br/>OpenAI-compatible API]

  WEB & MOB --> CF
  ADM --> CF
  NGX -->|/api/*| API
  NGX -->|/ws| RVB
  NGX -->|/admin| API
  NGX -->|/storage signed| S3
  API --> PG & RD & S3
  API -->|broadcast| RD --> RVB
  WRK --> PG & RD & S3 & FCM
  WRK -->|chat/completions stream| AIP
  SCH --> WRK
  WEB & MOB <-->|WebSocket| RVB
  FCM --> MOB & WEB
```

### 3.3 Request Flows (สำคัญ)

**Send message (text)**
```mermaid
sequenceDiagram
  participant C as Client
  participant A as API
  participant DB as Postgres
  participant R as Redis/Reverb
  participant W as Worker
  C->>A: POST /rooms/{id}/messages {client_message_id, body}
  A->>DB: BEGIN; SELECT room FOR UPDATE; seq = last_seq+1; INSERT message; UPDATE room.last_seq; COMMIT
  A-->>C: 201 {message}
  A->>R: broadcast message.created → private-room.{id}
  R-->>C: (all online members) message.created
  A->>W: dispatch NotifyMessage job
  W->>W: for each member: skip sender / muted / focused-on-room → FCM push
```

**Upload attachment (presigned)**
```mermaid
sequenceDiagram
  participant C as Client
  participant A as API
  participant S as MinIO
  participant W as Worker
  C->>A: POST /uploads {filename, mime, size, kind}
  A-->>C: 201 {upload_id, put_url, headers, expires_at}
  C->>S: PUT put_url (binary)
  C->>A: POST /uploads/{upload_id}/complete
  A->>S: HEAD object → verify size, sniff mime (first bytes)
  A-->>C: 200 {attachment_id, status: processing}
  A->>W: ProcessAttachment job
  W->>S: thumbnail / poster / EXIF strip → write derived objects
  W->>A: status=ready → broadcast attachment.ready (private-user)
  C->>A: POST /rooms/{id}/messages {attachment_ids:[...]}
```

### 3.4 Repository Layout (monorepo)
```
orgchat/
├── PRODUCT_SPEC.md              ← ไฟล์นี้
├── PRODUCT_SPEC_RULES.md        ← กติกาอัปเดต spec (ของ Tony)
├── CLAUDE.md / AGENTS.md        ← ชี้ให้ AI อ่าน 2 ไฟล์บน
├── openapi.yaml                 ← contract, generate client
├── apps/
│   ├── api/                     ← Laravel (API + Reverb + Filament admin + workers)
│   │   ├── app/Domain/{Auth,Workspace,Room,Message,Media,Notification,Search,Ai}/
│   │   │   └── (Actions, Services, Policies, Events, DTOs)
│   │   ├── app/Http/{Controllers,Requests,Resources,Middleware}/
│   │   ├── app/Filament/
│   │   ├── database/migrations
│   │   └── tests/{Unit,Feature}
│   ├── web/                     ← React
│   └── mobile/                  ← React Native (Expo)
├── packages/
│   ├── api-client/              ← generated from openapi.yaml (openapi-typescript + fetch wrapper)
│   ├── shared/                  ← types, zod schemas, constants (limits), i18n resources
│   └── chat-core/               ← platform-agnostic logic: message store, sync engine, outbox, unread calc, AI stream store
├── infra/
│   ├── docker-compose.yml, docker-compose.prod.yml
│   ├── nginx/
│   └── scripts/deploy-*.sh
└── .github/workflows/           ← CI
```

**กฎ**: logic ที่ไม่แตะ DOM/Native ต้องอยู่ใน `packages/chat-core` และมี unit test ที่นั่น (รันด้วย Vitest) เพื่อให้ web และ mobile ใช้ร่วมกัน

---

## 4. Data Model

กติการวม:
- Primary key ทุกตาราง = `id` ULID (`char(26)`) ยกเว้นตาราง pivot ระบุไว้
- ทุกตารางมี `created_at`, `updated_at` (timestamptz) ; ตารางที่ soft delete มี `deleted_at`
- ทุกตารางที่เป็นข้อมูล workspace-scoped **ต้องมี `workspace_id`** และ query ผ่าน global scope เสมอ (NFR-SEC-004)
- `bigint seq` ต่อห้อง เริ่มที่ 1
- ห้ามเก็บ URL ของไฟล์ใน DB เก็บ `storage_key` แล้ว sign ตอนอ่าน

### 4.1 ER Diagram
```mermaid
erDiagram
  users ||--o{ workspace_members : has
  workspaces ||--o{ workspace_members : has
  workspaces ||--o{ rooms : has
  rooms ||--o{ room_members : has
  users ||--o{ room_members : has
  rooms ||--o{ messages : has
  users ||--o{ messages : sends
  messages ||--o{ message_attachments : has
  attachments ||--o{ message_attachments : in
  messages ||--o{ message_mentions : has
  users ||--o{ devices : owns
  users ||--o{ sessions : owns
  users ||--o{ room_notification_settings : has
  workspaces ||--o{ audit_logs : has
  users ||--o{ ai_conversations : owns
  ai_conversations ||--o{ ai_messages : has
  users ||--o{ ai_user_memories : has
  workspaces ||--o{ public_chat_api_keys : issues
  workspaces ||--o{ public_chat_rooms : has
  public_chat_api_keys ||--o{ public_chat_rooms : created
  public_chat_rooms ||--o{ public_chat_messages : has
  public_chat_rooms ||--o{ public_chat_reads : has
  users ||--o{ public_chat_reads : has
  public_chat_messages ||--o{ public_chat_message_attachments : has
  attachments ||--o{ public_chat_message_attachments : in
  public_chat_rooms ||--o{ attachments : owns
```
> `public_chat_*` เป็น bounded context แยก (DEC-064): **ไม่มี** ความสัมพันธ์ใด ๆ กับ `rooms` / `room_members` / `messages` — ตารางเดียวที่ใช้ร่วมกับฝั่งภายในคือ `attachments` (DEC-068)

### 4.2 Tables

#### `users`
| column | type | notes |
|---|---|---|
| id | ulid PK | |
| username | citext UNIQUE | 3–32 ตัว `[a-z0-9._-]` lowercase เท่านั้น |
| password_hash | text | argon2id |
| display_name | varchar(80) | |
| avatar_attachment_id | ulid FK→attachments NULL | |
| status | enum `active`,`suspended`,`deactivated` | suspended = ชั่วคราว, deactivated = ถาวร |
| must_change_password | bool default true | บังคับเปลี่ยนตอน login ครั้งแรก/หลัง reset |
| password_changed_at | timestamptz | |
| failed_login_count | int default 0 | |
| locked_until | timestamptz NULL | |
| last_seen_at | timestamptz NULL | flush จาก Redis ทุก 60s |
| locale | varchar(5) default `th` | |
| timezone | varchar(64) default `Asia/Bangkok` | |
| is_system_admin | bool default false | เข้า Admin Panel |
| auth_provider | enum `local` default | เผื่อ SSO (P2) |
| created_by | ulid FK→users NULL | admin ที่สร้าง |
| ai_memory_enabled | bool default true | FR-AI-007 |
| ai_consented_at | timestamptz NULL | ยอมรับการเปิดเผยครั้งแรก (FR-AI-013) |

Index: `username`, `status`

#### `workspaces`
| column | type | notes |
|---|---|---|
| id | ulid PK | |
| slug | citext UNIQUE | `[a-z0-9-]` 3–40 |
| name | varchar(100) | |
| avatar_attachment_id | ulid NULL | |
| status | enum `active`,`archived` | archived = ห้าม login เข้า ws นี้ อ่านอย่างเดียวผ่าน admin |
| settings | jsonb | ดู Section 4.4 |
| message_retention_days | int NULL | NULL = เก็บตลอด |
| attachment_retention_days | int NULL | |

#### `workspace_members`
| column | type | notes |
|---|---|---|
| id | ulid PK | |
| workspace_id | FK | |
| user_id | FK | |
| role | enum `owner`,`admin`,`member` | |
| status | enum `active`,`removed` | removed = เคยอยู่ เก็บประวัติ |
| joined_at | timestamptz | |
| removed_at | timestamptz NULL | |
| invited_by | FK users NULL | |

Unique: `(workspace_id, user_id)`; Index: `(user_id, status)`

#### `rooms`
| column | type | notes |
|---|---|---|
| id | ulid PK | |
| workspace_id | FK | |
| type | enum `dm`,`group` | |
| name | varchar(100) NULL | NULL สำหรับ dm |
| description | varchar(500) NULL | |
| avatar_attachment_id | ulid NULL | |
| dm_key | varchar(64) NULL | `sha256(min(userA,userB)+':'+max(...))` กันสร้าง DM ซ้ำ; index `UNIQUE(workspace_id, dm_key)` (DEC-102) |
| created_by | FK users | |
| owner_id | FK users NULL | NULL สำหรับ dm |
| last_seq | bigint default 0 | seq ล่าสุดรวม system |
| last_user_seq | bigint default 0 | seq ล่าสุดที่ไม่ใช่ system (ใช้คำนวณ unread — FR-MSG-007) |
| last_message_id | ulid NULL | |
| last_message_at | timestamptz NULL | เรียง room list |
| member_count | int default 0 | denormalized |
| settings | jsonb | `{who_can_add_members: 'everyone'|'admins', who_can_edit_info: 'everyone'|'admins'}` |
| deleted_at | timestamptz NULL | soft delete |
| purge_after | timestamptz NULL | = deleted_at + 30d |
| is_secret | boolean default false | FR-ROOM-012 — ห้องลับ (หมดอายุตามที่ผู้สร้างกำหนด) |
| secret_expires_at | timestamptz NULL | จุดหมดอายุ = created + expiry_days (1..30); NULL สำหรับห้องปกติ |

Index: `(workspace_id, last_message_at desc)`, `(workspace_id, type)`

#### `room_members`
| column | type | notes |
|---|---|---|
| id | ulid PK | |
| room_id | FK | |
| user_id | FK | |
| workspace_id | FK | denormalized เพื่อ scope |
| role | enum `owner`,`admin`,`member` | dm = member ทั้งคู่ |
| last_read_seq | bigint default 0 | |
| last_read_at | timestamptz NULL | |
| joined_at | timestamptz | |
| left_at | timestamptz NULL | NULL = ยังอยู่ |
| hidden_at | timestamptz NULL | dm/group ที่ user ซ่อน (archive) จะโผล่เมื่อมีข้อความใหม่ |
| pinned_at | timestamptz NULL | P1 ปักหมุดห้อง |
| added_by | FK users NULL | |

Unique: `(room_id, user_id)`; Index: `(user_id, workspace_id, left_at)`

#### `messages`
| column | type | notes |
|---|---|---|
| id | ulid PK | |
| room_id | FK | |
| workspace_id | FK | |
| sender_id | FK users NULL | NULL = system |
| seq | bigint | monotonic ต่อห้อง |
| type | enum `text`,`image`,`video`,`file`,`system` | derived ตอนสร้าง |
| body | text NULL | ≤ 4000 chars, plain text (markdown-lite render ที่ client) |
| body_search | tsvector | generated column `to_tsvector('simple', body)` |
| client_message_id | uuid | idempotency |
| reply_to_message_id | ulid NULL FK messages | |
| system_event | jsonb NULL | `{event:'member_added', user_ids:[...], members:[{id, display_name}]}` (DEC-097: `members` is a write-time snapshot; rows before 2026-10-07 have `user_ids` only) |
| metadata | jsonb NULL | link preview (P2); `forward: {sender_id, display_name, message_id, room_id, created_at}` (FR-MSG-011) — server-internal, serialized only as `forwarded_from` |
| edited_at | timestamptz NULL | |
| edit_count | int default 0 | |
| deleted_at | timestamptz NULL | |
| deleted_by | FK users NULL | |
| delete_reason | enum `sender`,`moderator`,`retention` NULL | |

Unique: `(room_id, seq)`, `(room_id, sender_id, client_message_id)`; Index: `(room_id, seq desc)`, GIN `body_search`, `(workspace_id, created_at)`

> เมื่อลบ: `body` → NULL, attachments ถูก unlink + queue ลบไฟล์, แถวยังอยู่เพื่อรักษา seq และแสดง placeholder

#### `message_edits` (ประวัติแก้ไข — admin เห็น, user ไม่เห็น)
| column | type |
|---|---|
| id | ulid PK |
| message_id | FK |
| previous_body | text |
| edited_by | FK users |
| edited_at | timestamptz |

#### `attachments`
| column | type | notes |
|---|---|---|
| id | ulid PK | |
| workspace_id | FK | |
| uploader_id | FK users **NULL** | NULL เฉพาะไฟล์ที่ visitor ของ public chat อัปโหลด (FR-PCHAT-020, DEC-068) — เดิม NOT NULL |
| public_chat_room_id | FK public_chat_rooms NULL | ตั้งค่าเฉพาะไฟล์ของ public chat; internal claim ต้อง `whereNull('public_chat_room_id')` เสมอ |
| kind | enum `image`,`video`,`file`,`avatar` | visitor ใช้ได้เฉพาะ `image`/`video`/`file` |
| status | enum `pending`,`uploaded`,`processing`,`ready`,`failed`,`deleted` | |
| original_name | varchar(255) | sanitized |
| mime_type | varchar(127) | จาก sniff ไม่ใช่ที่ client บอก |
| size_bytes | bigint | |
| storage_key | varchar(512) | `ws/{workspace_id}/att/{id}/original` |
| checksum_sha256 | char(64) NULL | |
| width / height | int NULL | image/video |
| duration_ms | int NULL | video |
| derived | jsonb | `{thumb_sm: key, thumb_md: key, poster: key}` |
| expires_at | timestamptz NULL | pending upload หมดอายุใน 1 ชม. |
| deleted_at | timestamptz NULL | |

Index: `(status, expires_at)`, `(workspace_id, kind)`, `(public_chat_room_id)`
Constraint: `attachments_owner_chk CHECK (uploader_id IS NOT NULL OR public_chat_room_id IS NOT NULL)` — ไฟล์ที่ไม่มีเจ้าของทั้งสองฝั่งต้องเป็นไปไม่ได้ในระดับ DB (FR-PCHAT-020, TC-PCHAT-043)

#### `message_attachments` (pivot)
`message_id`, `attachment_id`, `position smallint` — PK `(message_id, attachment_id)`

#### `message_mentions` (PH2)
`message_id`, `user_id`, `workspace_id` — PK `(message_id, user_id)`; index `(user_id, workspace_id)`

#### `message_reactions` (P2 — สร้างตารางไว้ได้ ไม่ต้องทำ UI)
`message_id`, `user_id`, `emoji varchar(32)` — PK `(message_id, user_id, emoji)`

#### `sessions` (login session / refresh token)
| column | type | notes |
|---|---|---|
| id | ulid PK | |
| user_id | FK | |
| refresh_token_hash | char(64) UNIQUE | sha256 |
| device_id | FK devices NULL | |
| ip | inet | |
| user_agent | text | |
| last_used_at | timestamptz | |
| expires_at | timestamptz | 30 วัน rolling |
| revoked_at | timestamptz NULL | |
| revoked_reason | enum `logout`,`admin`,`password_change`,`rotation`,`expired` NULL | |

#### `devices` (สำหรับ push)
| column | type | notes |
|---|---|---|
| id | ulid PK | |
| user_id | FK | |
| platform | enum `ios`,`android`,`web` | |
| push_token | text NULL | FCM token |
| push_provider | enum `fcm`,`apns` NULL | |
| app_version | varchar(20) | |
| device_name | varchar(100) | |
| locale | varchar(5) | |
| last_active_at | timestamptz | |
| push_failed_count | int default 0 | ≥5 → ปิด token |
| push_disabled_at | timestamptz NULL | |

Unique: `(user_id, push_token)` where push_token not null

#### `room_notification_settings`
| column | type | notes |
|---|---|---|
| user_id, room_id | PK composite | |
| mode | enum `all`,`mentions`,`none` default `all` | `mentions` = PH2 |
| muted_until | timestamptz NULL | NULL = ไม่ mute, `infinity` = ตลอด |

#### `user_notification_settings`
`user_id PK`, `dnd_start time NULL`, `dnd_end time NULL`, `dnd_days int[]`, `sound bool`, `preview_in_push bool default true`, `privacy_mode bool default false` (FR-NOTI-008/009, DEC-087)

#### `audit_logs` (append-only)
| column | type | notes |
|---|---|---|
| id | ulid PK | |
| workspace_id | FK NULL | NULL = ระดับระบบ |
| actor_id | FK users NULL | NULL = system |
| actor_type | enum `user`,`admin`,`system` | |
| action | varchar(64) | เช่น `user.created`, `room.deleted`, `message.deleted_by_moderator` |
| target_type | varchar(32) | |
| target_id | ulid NULL | |
| context | jsonb | diff/ข้อมูลประกอบ ไม่เก็บ password |
| ip | inet NULL | |
| created_at | timestamptz | |

Index: `(workspace_id, created_at desc)`, `(actor_id, created_at desc)`, `(action)`

#### `app_settings` (key-value, แก้จาก admin)
`key varchar PK`, `value jsonb`, `updated_by`, `updated_at` — เก็บ limits ใน Section 4.4

#### `ai_providers` (System Admin เท่านั้น)
| column | type | notes |
|---|---|---|
| id | ulid PK | |
| name | varchar(60) | ชื่อแสดงใน admin เช่น "Z.AI GLM" |
| provider_type | enum `openai_compatible` | เผื่อ `anthropic`,`openai`,`azure_openai` (P2) |
| base_url | varchar(255) | https, ไม่มี `/` ท้าย |
| api_key_encrypted | text | `Crypt::encryptString`; ไม่เคยคืนออก API |
| api_key_last4 | char(4) | สำหรับแสดง `****abcd` |
| model | varchar(100) | เช่น `glm-5.2` |
| model_source | enum `list`,`custom` | |
| window_size | int | context tokens (glm-5.2 = 1,000,000; อื่น 200,000) |
| max_output_tokens | int default 4096 | |
| temperature | numeric(3,2) default 0.7 | |
| system_prompt | text | org-wide |
| memory_model | varchar(100) NULL | ใช้กับ extraction/compaction/title |
| timeout_seconds | int default 60 | first-token timeout |
| extra_headers | jsonb NULL | P1 |
| capabilities | jsonb | `{vision:false, include_usage:true}` เรียนรู้จาก test/response |
| is_enabled | bool default true | |
| is_default | bool default false | มีได้ 1 แถว (partial unique index) |
| allowed_workspace_ids | jsonb NULL | NULL = ทุก ws |
| daily_message_limit_per_user | int NULL | override `ai.daily_message_limit_per_user` |
| price_per_1k_in / price_per_1k_out | numeric NULL | P1 สำหรับประมาณต้นทุน |
| last_tested_at | timestamptz NULL | |
| last_test_status | jsonb NULL | `{ok, latency_ms, error}` |
| created_by / updated_by | FK users | |

#### `ai_conversations` (ของผู้ใช้ ไม่ผูก workspace)
| column | type | notes |
|---|---|---|
| id | ulid PK | |
| user_id | FK | เจ้าของ |
| title | varchar(100) NULL | auto หรือผู้ใช้ตั้ง |
| title_source | enum `auto`,`user` NULL | |
| summary | text NULL | rolling summary ของช่วงเก่า (FR-AI-005) |
| summary_up_to_seq | bigint default 0 | ข้อความ ≤ seq นี้ถูกสรุปแล้ว |
| summary_tokens | int default 0 | |
| token_ratio | numeric(6,3) NULL | EMA actual/estimate สำหรับ TokenEstimator |
| last_seq | bigint default 0 | |
| message_count | int default 0 | |
| total_tokens_in / total_tokens_out | bigint default 0 | |
| last_message_at | timestamptz NULL | เรียง list |
| archived_at | timestamptz NULL | |
| deleted_at | timestamptz NULL | soft delete |
| purge_after | timestamptz NULL | +30d |

Index: `(user_id, deleted_at, last_message_at desc)`

#### `ai_messages`
| column | type | notes |
|---|---|---|
| id | ulid PK | |
| conversation_id | FK | |
| user_id | FK | denormalized (เจ้าของ) |
| workspace_id | FK NULL | ws ที่ active ตอนส่ง (เพื่อ usage) |
| seq | bigint | ต่อ conversation |
| role | enum `user`,`assistant` | system prompt ไม่เก็บเป็นข้อความ |
| content | text NULL | NULL ขณะ pending/streaming (อ่านจาก Redis) |
| content_search | tsvector / trgm index | FR-AI-020 |
| status | enum `pending`,`streaming`,`completed`,`failed`,`cancelled` | user msg = completed เสมอ |
| error_code | varchar(40) NULL | |
| error_detail | text NULL | ข้อความจาก provider ตัด 500 ตัว (admin เห็น) |
| client_message_id | uuid NULL | user msg เท่านั้น |
| parent_message_id | ulid NULL | assistant → user msg ที่ตอบ (FR-AI-009) |
| superseded_at | timestamptz NULL | ถูก regenerate/แก้แล้ว |
| model | varchar(100) NULL | ที่ใช้จริง |
| finish_reason | varchar(20) NULL | stop / length / cancelled |
| tokens_prompt / tokens_completion | int NULL | จาก usage หรือ estimate |
| tokens_source | enum `provider`,`estimated` NULL | |
| latency_first_token_ms / latency_total_ms | int NULL | |
| attachments | jsonb NULL | P2 (FR-AI-016) |
| started_at / completed_at | timestamptz NULL | |

Unique: `(conversation_id, seq)`, `(conversation_id, client_message_id)` where not null; Index: `(conversation_id, seq desc)`, GIN trgm `content`

#### `ai_user_memories`
| column | type | notes |
|---|---|---|
| id | ulid PK | |
| user_id | FK | ข้าม workspace (DEC-016) |
| content | varchar(300) | |
| category | enum `profile`,`preference`,`project`,`other` | |
| importance | smallint 1–5 | |
| source | enum `extracted`,`user` | |
| source_conversation_id / source_message_id | ulid NULL | |
| last_used_at | timestamptz NULL | อัปเดตเมื่อถูก inject |
| deleted_at | timestamptz NULL | ผู้ใช้ลบ = hard delete ทันที (ไม่ soft) — column ไว้สำหรับ evict |

Index: `(user_id, importance desc, last_used_at desc)`, GIN trgm `content`

#### `ai_usage_daily`
`user_id`, `workspace_id NULL`, `date`, `messages int`, `tokens_in bigint`, `tokens_out bigint`, `tokens_memory bigint` (extraction/compaction/title), `failed int` — PK `(user_id, workspace_id, date)`

เพิ่มใน `users`: `ai_memory_enabled bool default true`, `ai_consented_at timestamptz NULL`

#### `public_chat_api_keys` (FR-PCHAT-030/032)
| column | type | notes |
|---|---|---|
| id | ulid PK | |
| workspace_id | FK workspaces cascade | ห้องทุกห้องที่ key นี้สร้างอยู่ใน workspace นี้ |
| name | varchar(80) | ชื่อที่แอดมินตั้งให้ integration |
| key_id | char(32) UNIQUE | `pck_` + hex 28 ตัว — ตัวระบุสาธารณะ ใส่ log ได้ |
| secret_ciphertext | text | `Crypt::encryptString(secret)` ด้วย APP_KEY (DEC-062); model `$hidden` — ไม่มี endpoint/ฟิลด์ Filament ใดอ่านคืน |
| secret_last4 | char(4) | แสดงผลอย่างเดียว `****abcd` (คู่ขนานกับ `ai_providers.api_key_last4`) |
| created_by_admin_id | FK users nullOnDelete | System Admin ที่กดออก key |
| last_used_at | timestamptz NULL | เขียนอย่างมาก 1 ครั้ง/นาที/key (TC-PCHAT-037) |
| revoked_at | timestamptz NULL | เพิกถอนแล้ว — ห้องเดิมยังใช้งานต่อได้ (FR-PCHAT-032) |

Index: `(workspace_id, revoked_at)` · secret ปรากฏเป็น plaintext เพียงครั้งเดียวใน Filament notification ตอนออก key

#### `public_chat_rooms` (FR-PCHAT-001)
| column | type | notes |
|---|---|---|
| id | ulid PK | partner อ้างถึงห้องด้วย id นี้เท่านั้น ไม่ใช่ `code` (FR-PCHAT-030) |
| workspace_id | FK workspaces cascade | |
| api_key_id | FK public_chat_api_keys nullOnDelete | provenance อย่างเดียว ไม่ใช่เจ้าของห้อง |
| code | char(64) UNIQUE | `bin2hex(random_bytes(32))` — credential เดียวของ visitor (DEC-063); หมุนได้ด้วย API-203 |
| customer_name | varchar(120) | ingest ผ่าน `visitorDisplayName` (trim, ตัด control chars) |
| provider_name | varchar(120) | ชื่อฝั่งลูกค้าที่ใช้ประกอบป้ายภายนอก |
| status | varchar(12) default `new` | `new`,`in_progress`,`done`,`problem` |
| assigned_to | FK users nullOnDelete | active workspace member เท่านั้น |
| claimed_at | timestamptz NULL | เวลา auto-claim (FR-PCHAT-009) |
| first_response_at | timestamptz NULL | เขียนโดย UPDATE เดียวกับ auto-claim ห้ามเขียนทับ — ใช้วัด first-response time |
| external_ref | varchar(120) NULL | เลข ticket ฝั่งลูกค้า |
| meta | jsonb NULL | payload อิสระของลูกค้า **ไม่เคย** ถูก serialize ให้ visitor |
| locale | char(2) default `th` | FR-I18N-001 |
| last_seq / last_visitor_seq / last_agent_seq | int default 0 | `needsReply` = last_visitor_seq > last_agent_seq |
| last_message_at | timestamptz NULL | |
| expires_at | timestamptz | created_at + `publicchat.link_ttl_days` |
| closed_at | timestamptz NULL | ตั้งพร้อม status `done` |
| deleted_at | timestamptz NULL | soft delete |

Index: `(workspace_id, status, last_message_at desc)`, `(workspace_id, assigned_to)` · Unique บางส่วน `(workspace_id, external_ref) WHERE external_ref IS NOT NULL` (idempotency ของ API-200 — **ไม่รวม** `api_key_id` เพื่อให้ retry หลัง rotate key ไม่สร้างห้องซ้ำ)

#### `public_chat_messages` (FR-PCHAT-002)
| column | type | notes |
|---|---|---|
| id | ulid PK | |
| room_id | FK public_chat_rooms cascade | |
| workspace_id | FK workspaces cascade | denormalise ไว้กัน cross-tenant: ทุก query กรอง `workspace_id` ซ้ำอีกชั้น (DEC-070) |
| seq | int | ต่อห้อง เริ่ม 1 เพิ่มทีละ 1 ภายใต้ `lockForUpdate` เดียวกับ auto-claim |
| sender_kind | varchar(8) | `visitor`,`agent`,`system` — server กำหนดจาก tier เสมอ ไม่เคยรับจาก payload |
| sender_user_id | FK users nullOnDelete | NULL สำหรับ visitor/system |
| agent_username_snapshot | varchar(64) NULL | snapshot ตอนเขียน — serializer ฝั่ง public **ไม่ join `users`** |
| provider_name_snapshot | varchar(120) NULL | เช่นเดียวกัน |
| type | varchar(8) | `text`,`image`,`video`,`file`,`system` — ไม่มีชนิด call/meet ในบริบทนี้ |
| body | text NULL | ยาวไม่เกิน `publicchat.max_message_length` |
| reply_to_message_id | ulid NULL FK public_chat_messages | inline reply/quote ภายในห้องเดียวกันเท่านั้น (NG4); payload ฝั่ง public ส่งเฉพาะ snippet |
| system_event | varchar(24) NULL | `claimed`,`reassigned`,`status_changed`,`closed_by_customer`,`link_rotated` |
| system_meta | jsonb NULL | `{from,to,actor_username}`; แถว system มี `body` NULL เพื่อให้แต่ละ serializer render ตาม locale ของผู้อ่าน |
| client_message_id | varchar(64) NOT NULL | visitor ต้องส่งเป็น UUID; agent ใช้ `crypto.randomUUID()`; แถว system server สร้าง ULID ให้เอง (DEC-066) |
| deleted_at | timestamptz NULL | soft delete |
| deleted_by | FK users nullOnDelete | |

Unique: `(room_id, seq)`, `(room_id, sender_kind, client_message_id)` — ทุกคอลัมน์ NOT NULL จึงไม่ตกหลุม NULL-distinct ของ Postgres และ visitor จอง client id ทับ agent ไม่ได้ · Index: `(room_id, seq desc)`

#### `public_chat_message_attachments` (pivot)
`message_id` FK public_chat_messages cascade, `attachment_id` FK attachments cascade, `position smallint default 0` — PK `(message_id, attachment_id)`
แยกจาก `message_attachments` เพราะ pivot นั้น FK ไปที่ `messages` การใช้ซ้ำต้องทำ FK เป็น nullable/polymorphic ซึ่งคือการปนเปื้อนที่ DEC-064 ตั้งใจกัน

#### `public_chat_reads` (FR-PCHAT-010)
`room_id` FK public_chat_rooms cascade, `user_id` FK users cascade, `workspace_id` FK workspaces cascade, `last_read_seq int default 0`, `updated_at` — PK `(room_id, user_id)`
read pointer ต่อ agent (ไม่ใช่ต่อห้อง) ใช้คำนวณ `unread_count` ใน API-220/221; `needs_reply` ระดับคิวยังคำนวณจาก `last_visitor_seq`/`last_agent_seq` ของห้องเพื่อให้ลำดับคิวเหมือนกันทุกคน

#### `room_export_tokens` (FR-REXT — §5.19)
| column | type | notes |
|---|---|---|
| id | ulid PK | |
| workspace_id | FK workspaces cascade | denormalised จากห้อง — machine tier ใช้เป็น scope ตอน resolve ห้อง |
| room_id | FK rooms cascade | **binding = scope**: token อ่านได้ห้องเดียวคือห้องนี้ (FR-REXT-003) |
| name | varchar(80) | ชื่อที่ผู้ดูแลตั้งให้ integration (อ้างอิงภายใน) |
| token_hash | char(64) UNIQUE | `sha256(plaintext)` hex — **hash ไม่ใช่ ciphertext** (DEC-107): verify ด้วยการ lookup แบบ equality จึงไม่ต้องมี key material ที่ APP_KEY; model `$hidden` — ไม่มี endpoint/ฟิลด์ Filament ใดอ่านคืน |
| token_last4 | char(4) | แสดงผลอย่างเดียว `****abcd` (คู่ขนานกับ `public_chat_api_keys.secret_last4`) |
| created_by | FK users nullOnDelete | ผู้ที่กดออก token (room admin+ / ws admin / system admin) |
| expires_at | timestamptz NULL | NULL = ไม่หมดอายุ; เลยกำหนดแล้ว → 401 `REXT_TOKEN_EXPIRED` |
| last_used_at | timestamptz NULL | เขียนอย่างมาก 1 ครั้ง/นาที/token (graft 7 เดียวกับ `public_chat_api_keys`) — สถิติการอ่านตัวจริงคือ audit row |
| revoked_at | timestamptz NULL | เพิกถอนแล้ว = UPDATE แถว ไม่เคย DELETE (audit + provenance อยู่ครบ — FR-PCHAT-032 precedent) |

Index: UNIQUE `token_hash` · `(room_id, revoked_at)` · `(workspace_id, created_at)` — plaintext (`rex_` + 64 hex) ปรากฏเพียงครั้งเดียวใน issuance response / Filament notification ตอนออก token; ไม่มี endpoint ใดอ่านคืนได้ (เสียแล้ว → revoke + ออกใหม่)

### 4.3 Retention / Purge Jobs
| Job | ความถี่ | ทำอะไร |
|---|---|---|
| `PurgeExpiredUploads` | ทุก 15 นาที (โค้ดปัจจุบันลงตาราง `hourly` — `routes/console.php`; ความถี่ไม่ใช่ตัวกำหนดอายุ orphan, grace period เป็นตัวกำหนด) | ลบ attachments `pending` ที่ `expires_at < now()` ทั้งใน DB และ MinIO; **และกวาดรอบที่สอง (DEC-073)** — attachment ของ public chat (`public_chat_room_id` ไม่เป็น NULL) ที่อัปโหลดเสร็จแล้ว (`uploaded`/`processing`/`ready`/`failed` — `finish()` ตั้ง `expires_at = NULL` จึงไม่เคยเข้าเงื่อนไขแรก) แต่ไม่มี pivot ใดใน 4 ตารางอ้างถึง และ `created_at` เก่ากว่า 24 ชม. → hard delete แถว + original + derived (แถวที่ถูก claim ระหว่างกวาด รอด เพราะ DELETE ยืนยัน NOT EXISTS ซ้ำ); attachment ภายใน (`public_chat_room_id` NULL) ไม่ถูกแตะเลย |
| `ExpireSecretRooms` | ทุกนาที | FR-ROOM-012 — ห้องลับที่ `secret_expires_at <= now()` (รวมห้องที่ถูก soft delete ไปก่อนหน้า) → จบ call ที่ค้าง, broadcast EVT-003, mark attachments ลบ + queue ลบไฟล์ทันที, hard delete room/messages/members/notes (access ถูกปฏิเสธตั้งแต่จุดหมดอายุแล้ว — job นี้ยกเลิกพื้นที่จัดเก็บเท่านั้น) |
| `PurgeDeletedRooms` | ทุกวัน 03:00 | ห้องที่ `purge_after < now()` → hard delete messages, attachments, members |
| `ApplyRetentionPolicy` | ทุกวัน 03:30 | ตาม `workspaces.message_retention_days` → soft delete `delete_reason=retention`; **ครอบคลุม `public_chat_messages` ด้วยค่า retention เดียวกัน** (soft delete ผ่าน `deleted_at` โดย `deleted_by` เป็น NULL — ตารางนี้ไม่มีคอลัมน์ `delete_reason` และไม่ต้องเพิ่ม) ส่วนแถว `public_chat_rooms` ไม่ถูกแตะ เพื่อให้ Admin ยังเห็นว่ามี conversation นั้นอยู่ |
| `PurgeOrphanAttachments` | ทุกวัน 04:00 | attachments ที่ไม่มี message/avatar อ้างถึง > 24 ชม. — **การอ้างถึงนับรวม `public_chat_message_attachments` ด้วย** (FR-PCHAT-020): ไฟล์ที่ visitor ส่งสำเร็จแล้วมี `uploader_id` NULL แต่ไม่ใช่ orphan และต้องไม่ถูกลบ; ticket ของ public chat ที่ค้างไม่ถูก claim ยังถูกเก็บกวาดตามปกติ |
| `FlushPresence` | ทุก 60 วิ | Redis `last_seen` → `users.last_seen_at` |
| `CleanupSessions` | ทุกวัน | ลบ sessions หมดอายุ/revoked > 90 วัน |
| `PruneAuditLogs` | ทุกเดือน | > 2 ปี → archive เป็นไฟล์ใน MinIO แล้วลบ |
| `PurgeDeletedAiConversations` | ทุกวัน 03:15 | `ai_conversations.purge_after < now()` → hard delete messages; memories คงอยู่ |
| `CompactConversation` | on-demand (unique ต่อ conversation) | FR-AI-005 |
| `ExtractMemories` | on-demand (unique + delay 60s) | FR-AI-006 |
| `PruneAiRedisBuffers` | ทุก 1 ชม. | ลบ `ai:gen:*` ของ message ที่ completed/failed > 1 ชม. (กัน TTL หลุด) |
| `ReapStuckAiGenerations` | ทุก 5 นาที | DEC-109 — ปิด `pending`/`streaming` ที่ค้าง >30 นาที เป็น `failed` + broadcast `ai.message.failed` กัน conversation ติด `409 AI_GENERATION_IN_PROGRESS` ถาวร (FR-AI-003) |
| `RollupAiUsage` | ทุกวัน 00:10 | สรุป `ai_usage_daily` → monthly + ตรวจ ws token budget (FR-AI-010) |

### 4.4 Configurable Limits (default — แก้ได้ที่ Admin → Settings)
| key | default | ใช้ที่ |
|---|---|---|
| `message.max_length` | 4000 | FR-MSG-001 |
| `message.edit_window_minutes` | 1440 (24 ชม.) ; 0 = ไม่จำกัด | FR-MSG-005 |
| `message.max_attachments` | 10 | FR-MSG-002 |
| `message.forward_max_messages` | 20 (1–100) | FR-MSG-011 |
| `message.forward_max_rooms` | 10 (1–50) | FR-MSG-011 |
| `upload.image.max_bytes` | 20 MB | FR-MEDIA-002 |
| `upload.avatar.max_bytes` | 5 MB (5242880) | FR-PROF-006 — ใช้กับ `kind=avatar` แทน `upload.image.max_bytes`; เกิน → `422 MEDIA_TOO_LARGE` |
| `upload.video.max_bytes` | 200 MB | |
| `upload.file.max_bytes` | 100 MB | |
| `upload.image.allowed_mimes` | jpeg, png, gif, webp, heic | |
| `upload.video.allowed_mimes` | mp4, quicktime, webm | |
| `upload.file.blocked_extensions` | exe, bat, cmd, sh, ps1, msi, scr, js, jar, com, vbs | ป้องกัน malware |
| `room.group.max_members` | 500 | FR-ROOM-002 |
| `room.deleted_purge_days` | 30 | FR-ROOM-008 |
| `call.max_participants` | 8 (แก้ได้ 2–50) | FR-CALL-006 — snapshot ตอนสร้าง call/meeting ใหม่เท่านั้น; dm คงที่ 2 |
| `auth.password.min_length` | 10 | FR-AUTH-005 |
| `auth.lockout.threshold` | 10 ครั้ง/15 นาที | FR-AUTH-006 |
| `auth.lockout.minutes` | 15 | |
| `auth.access_token_ttl_minutes` | 60 | FR-AUTH-002 |
| `auth.refresh_token_ttl_days` | 30 | |
| `auth.max_sessions_per_user` | 10 | เกิน → revoke เก่าสุด |
| `presence.offline_after_seconds` | 60 | FR-RT-004 |
| `typing.ttl_seconds` | 5 | FR-RT-003 |
| `push.suppress_if_focused_seconds` | 30 | FR-NOTI-004 |
| `storage.quota_per_workspace_gb` | NULL (ไม่จำกัด) | FR-ADM-010 |
| `ai.enabled` | true | FR-AI-001 |
| `ai.memory.enabled` | true | FR-AI-006 |
| `ai.memory.max_per_user` | 200 | FR-AI-006 |
| `ai.memory.inject_max` | 30 รายการ | FR-AI-006 |
| `ai.memory.inject_max_tokens` | 1500 | FR-AI-006 |
| `ai.daily_message_limit_per_user` | 200 | FR-AI-010 |
| `ai.max_message_chars` | 32000 | FR-AI-003 |
| `ai.max_concurrent_per_user` | 2 | FR-AI-003 |
| `ai.compaction.trigger_ratio` | 0.6 | FR-AI-005 |
| `ai.stream.flush_interval_ms` | 100 | FR-AI-003 |
| `ai.deleted_purge_days` | 30 | FR-AI-002 |
| `ai.admin_review_enabled` | false | FR-AI-013 |
| `ai.push_suppress_if_focused_seconds` | 30 | FR-AI-003 |
| `publicchat.enabled` | **false** | FR-PCHAT-034 — ฟีเจอร์ออกสู่ production ในสถานะปิด (DEC-071) |
| `publicchat.link_ttl_days` | 30 (แก้ได้ 1–365) | FR-PCHAT-012 — ต้องมีแถวใน `Settings::ranges()` คู่กันเสมอ |
| `publicchat.max_message_length` | 4000 (แก้ได้ 1–32000) | FR-PCHAT-002 — ต้องมีแถวใน `Settings::ranges()` คู่กันเสมอ |

---

## 5. Functional Requirements

รูปแบบแต่ละข้อ: **ID · ชื่อ · Priority · Phase** → Behavior → Acceptance Criteria (AC) → Edge cases → Refs (API/EVT/TC)

### 5.1 AUTH — Authentication & Session

#### FR-AUTH-001 Login ด้วย username/password — P0 · PH1
- **Behavior**: `POST /auth/login` รับ `username`, `password`, `device` (platform, name, app_version) → คืน `access_token` (TTL 60 นาที), `refresh_token` (TTL 30 วัน, rotating), `user`, `workspaces[]`, `must_change_password`
- **AC**
  - [ ] username ไม่สน case (`Tony` = `tony`)
  - [ ] password ผิด → `401 AUTH_INVALID_CREDENTIALS` ข้อความเดียวกันไม่ว่า username จะมีหรือไม่ (กัน enumeration)
  - [ ] user `suspended`/`deactivated` → `403 AUTH_ACCOUNT_DISABLED` (ไม่ระบุว่าแบบไหน)
  - [ ] login สำเร็จ → `failed_login_count` reset, สร้าง `sessions` + `devices` row, audit `auth.login`
  - [ ] ถ้า `must_change_password=true` → token ที่ได้ใช้ได้เฉพาะ `POST /auth/change-password` และ `GET /me` (middleware `password.fresh`)
  - [ ] ไม่มี workspace ที่ active เลย → login ได้ แต่ client แสดงหน้า "ยังไม่ได้ถูกเพิ่มเข้า workspace ติดต่อแอดมิน"
- **Edge**: username ที่มี whitespace → trim; login พร้อมกัน 2 device → ได้ 2 session; เกิน `max_sessions_per_user` → revoke session ที่ `last_used_at` เก่าสุด แล้ว broadcast `session.revoked` ไปหา device นั้น
- **Refs**: API-001, TC-AUTH-001..008

#### FR-AUTH-002 Access / Refresh token — P0 · PH1
- **Behavior**: access token เป็น opaque token (hash เก็บใน `personal_access_tokens` แบบ Sanctum) หมดอายุ 60 นาที; `POST /auth/refresh` ด้วย refresh token → ออก access ใหม่ + refresh ใหม่ (rotation), refresh เก่าถูก revoke ทันที (`rotation`)
- **AC**
  - [ ] ใช้ refresh token ที่ถูก rotate ไปแล้วซ้ำ → `401 AUTH_REFRESH_REUSED` และ **revoke ทั้ง session** (token theft detection) + audit `auth.refresh_reuse_detected`
  - [ ] refresh token หมดอายุ → `401 AUTH_REFRESH_EXPIRED`
  - [ ] refresh ต่ออายุ `sessions.expires_at` = now + 30 วัน (rolling)
  - [ ] access token ส่งใน header `Authorization: Bearer` เท่านั้น ไม่รับผ่าน query string (ยกเว้น WebSocket auth ที่ใช้ POST `/broadcasting/auth`)
- **Refs**: API-002, TC-AUTH-009..012

#### FR-AUTH-003 Logout & จัดการ session/device — P0 · PH1
- **Behavior**: `POST /auth/logout` revoke session ปัจจุบัน + ลบ push token ของ device นั้น; `GET /me/sessions` เห็นทุก session (device name, platform, ip, last_used_at, is_current); `DELETE /me/sessions/{id}` revoke อันอื่น; `POST /auth/logout-all`
- **AC**
  - [ ] หลัง logout access token เดิมใช้ไม่ได้ทันที (ตรวจ revoked ทุก request, cache ผล 60s ได้)
  - [ ] revoke session อื่น → device นั้นได้รับ `EVT session.revoked` ผ่าน `private-user.{id}` และ push แจ้ง "ออกจากระบบจากอุปกรณ์อื่น"
- **Refs**: API-003..006, TC-AUTH-013..016

#### FR-AUTH-004 เปลี่ยนรหัสผ่าน — P0 · PH1
- **Behavior**: `POST /auth/change-password {current_password, new_password}` → ตรวจ policy, อัปเดต hash, `must_change_password=false`, revoke session อื่นทั้งหมด (`password_change`) ยกเว้นปัจจุบัน
- **AC**
  - [ ] new_password เท่ากับ current → `422 AUTH_PASSWORD_REUSED`
  - [ ] ผ่านแล้ว audit `auth.password_changed`
- **Refs**: API-007, TC-AUTH-017..019

#### FR-AUTH-005 Password policy — P0 · PH1
- ≥ `auth.password.min_length` (10), มีทั้งตัวอักษรและตัวเลข, ไม่เท่ากับ username, ไม่อยู่ใน top-10k common list, ≤ 128 ตัว, รองรับ unicode
- hash ด้วย argon2id (memory 64MB, time 4) ; rehash อัตโนมัติถ้า params เปลี่ยน
- **Refs**: TC-AUTH-020..024 (unit: `PasswordPolicy`)

#### FR-AUTH-006 Brute-force protection — P0 · PH1
- rate limit `/auth/login` = 5 req/นาที ต่อ `(ip)` และ 10 req/15 นาที ต่อ `(username)`
- ล้มเหลวครบ `auth.lockout.threshold` → `locked_until = now + 15m` ตอบ `423 AUTH_LOCKED` พร้อม `retry_after_seconds`
- ปลดล็อกได้โดย admin (`FR-ADM-004`) หรือรอหมดเวลา
- **Refs**: TC-AUTH-025..028

#### FR-AUTH-007 ตรวจสอบสิทธิ์ทุก request — P0 · PH1
- middleware ลำดับ: `auth:api` → `account.active` → `password.fresh` → `workspace.context` (ถ้า route ต้องการ)
- ทุก workspace-scoped route ต้องมี header `X-Workspace-Id`; ไม่มี → `400 WS_HEADER_REQUIRED`; ไม่ใช่ member active → `403 WS_FORBIDDEN`
- **Refs**: TC-AUTH-029..032

#### FR-AUTH-008 สมัครสมาชิกผ่านคำเชิญ QR/ลิงก์ แบบใช้ครั้งเดียว — P1 · PH2 (DEC-081)
- **Behavior**: `GET /join/{token}` (public, ไม่ auth) ตรวจ token → คืนชื่อ workspace ให้แสดงหน้า preview ก่อนสมัคร ถูกเรียกซ้ำได้ไม่จำกัดครั้งโดยไม่ consume; `POST /join/{token} {username, password, display_name, locale?}` (public, ไม่ auth) → สร้าง user ใหม่ (username ต้องตรง `[a-z0-9._-]{3,32}` เหมือน §4.1) + เพิ่มเข้า workspace เป็น `role=member` แบบ atomic (`lockForUpdate` ภายใน transaction เดียว), ผูก token เป็น used ทันที, คืน `access_token`/`refresh_token` เหมือน login (ล็อกอินอัตโนมัติหลังสมัคร ไม่ต้อง login แยก)
- **AC**
  - [ ] token ไม่พบ/หมดอายุ/ถูกใช้ไปแล้ว/ถูก revoke → `404 INVITE_NOT_FOUND` / `410 INVITE_EXPIRED` / `409 INVITE_ALREADY_USED` / `410 INVITE_REVOKED` ตามลำดับ
  - [ ] username ไม่ตรง `[a-z0-9._-]{3,32}` → `422 VALIDATION_FAILED`; username ซ้ำ → `422 AUTH_USERNAME_TAKEN`; password ไม่ผ่าน policy → ใช้กฎเดียวกับ FR-AUTH-005 (`422 AUTH_PASSWORD_WEAK`)
  - [ ] สอง request พร้อมกันกับ token เดียวกัน (race) → ผ่านแค่ 1 คำขอ, อีกคำขอได้ `409 INVITE_ALREADY_USED` — พิสูจน์ด้วย HTTP request คู่ขนานจริง ไม่ใช่แค่ sequential
  - [ ] สมัครสำเร็จ → `must_change_password=false` (ผู้ใช้ตั้งรหัสเอง), `locale` ตามที่หน้า join ส่งมา (ไม่ hardcode), audit `auth.registered_via_invite` + `workspace.member_added`, broadcast `EVT-020 workspace.member_added` เหมือน FR-ADM-005
  - [ ] rate limit: `POST /join/{token}` = 5 req/นาที ต่อ ip; `GET /join/{token}` = 30 req/นาที ต่อ ip
- **Refs**: API-232, API-233, TC-AUTH-033..038

### 5.2 WS — Workspace

#### FR-WS-001 รายการ workspace ของฉัน — P0 · PH1
- `GET /me/workspaces` คืน workspace ที่ status=active และฉันเป็น member active พร้อม `role`, `unread_rooms_count`, `has_mentions` (PH2)
- **Refs**: API-010, TC-WS-001..003

#### FR-WS-002 สลับ workspace — P0 · PH1
- Client เก็บ `current_workspace_id` (local); เปลี่ยนแล้ว: unsubscribe channel เดิม, subscribe ใหม่, โหลด room list ใหม่, ส่ง header ใหม่ทุก request; **ไม่ต้อง login ใหม่**
- **AC**
  - [ ] สลับแล้ว draft/scroll position ของ workspace เดิมยังอยู่ (client-side cache แยกตาม ws)
  - [ ] ถ้าถูกถอดจาก workspace ระหว่างใช้งาน → ได้รับ `EVT workspace.member_removed` → client เด้งออกไป workspace อื่นหรือหน้า "ไม่มี workspace"
  - [ ] Badge unread ของ workspace อื่นอัปเดต realtime ผ่าน `private-user.{id}` (`EVT workspace.unread_changed`)
- **Refs**: EVT-020, EVT-021, TC-WS-004..007

#### FR-WS-003 Workspace isolation — P0 · PH1
- ผู้ใช้เห็น users/rooms/messages/attachments เฉพาะ workspace ที่ header ระบุและตนเป็น member
- **AC**
  - [ ] เรียก `GET /rooms/{id}` ของห้องใน workspace อื่น (แม้ตนเป็น member ของ ws นั้น แต่ header ระบุ ws ปัจจุบัน) → `404 NOT_FOUND` (ไม่ใช่ 403 เพื่อไม่ leak existence)
  - [ ] presigned URL ของ attachment ผูก `workspace_id`; เรียกจาก ws อื่น → 404
  - [ ] Search ไม่ข้าม workspace
- **Refs**: NFR-SEC-004, TC-WS-008..012

#### FR-WS-004 Workspace Admin จัดการ member (ระดับ workspace) — P1 · PH2
- WA ทำได้: ดู member list, ตั้ง role admin/member (ไม่แตะ owner), ถอด member (ผลเหมือน FR-ADM-006 แต่จำกัดใน ws ตน), แก้ชื่อ/รูป workspace
- แก้ชื่อ/รูป workspace (DEC-093): owner/admin ของ ws นั้น หรือ system admin → `PATCH /workspace`; member → `403 WS_FORBIDDEN`. ชื่อ 1–100 ตัวอักษร (trim), slug ไม่เปลี่ยน; รูป = attachment `kind=avatar` ของตนที่ `ready` (`422 AVATAR_INVALID`), `null` = ลบรูป. ทุก payload ของ workspace (API-001, API-010, API-012, API-013) มี `avatar_attachment_id` + `avatar {sm, md, animated}`. เปลี่ยนจริงเท่านั้นจึงมี audit `workspace.updated` + EVT-088. Web: เมนูบัญชี → "เปลี่ยนชื่อ workspace" / "เปลี่ยนรูป workspace" (เฉพาะ owner/admin/system admin), แถบข้างแสดงรูปแทนตัวอักษรแรก; Expo ได้ type แต่ยังไม่มี UI
- SA ผ่าน Admin Panel ทำได้ทั้งหมดรวม assign user เข้า ws (FR-ADM-005)
- **Refs**: API-012..015, EVT-088, DEC-093, TC-WS-013..018, TC-WS-025..031, TC-WEB-WSINFO-001..009

#### FR-WS-005 ไดเรกทอรีสมาชิก — P0 · PH1
- `GET /members?q=` ค้นด้วย display_name/username, คืน `id, username, display_name, avatar, role, presence, last_seen_at`; paginate 50; user `deactivated` ถูกซ่อน (ยกเว้นยังอยู่ในห้อง แสดงเป็น "บัญชีถูกปิด")
- **Refs**: API-011, TC-WS-019..021

#### FR-WS-006 Owner/Admin สร้างคำเชิญ QR แบบใช้ครั้งเดียว — P1 · PH2 (DEC-081)
- **Behavior**: WS Admin/Owner กด "เชิญสมาชิกผ่าน QR" (บัญชี dropdown) → `POST /workspace-invites` (auth ws, ws admin+) → ออก token ใหม่ (64-hex random, เก็บเป็น sha256 hash เหมือน access/refresh token — ไม่เก็บ plaintext), `expires_at = now + 24h`, คืน `{id, token, join_url, expires_at}` ครั้งเดียว; client render QR จาก `join_url` ฝั่ง client เอง (ไม่ generate รูปที่ server); ปุ่ม "ยกเลิกลิงก์เชิญ" เรียก `DELETE /workspace-invites/{id}` (revoke, บล็อกการใช้ token ทันทีแม้ยังไม่หมดอายุ)
- **AC**
  - [ ] เฉพาะ WS Admin/Owner/System Admin เท่านั้นที่เรียกได้ (`403 WS_FORBIDDEN`)
  - [ ] token ที่ยังไม่ถูกใช้/revoke และไม่หมดอายุ ดูหน้า preview (`GET /join/{token}`) ซ้ำได้ไม่จำกัดครั้ง แต่สมัครสำเร็จได้แค่ 1 ครั้ง
  - [ ] revoke invite ของ workspace อื่น (แม้เป็น admin ของ ws ตน) → `404 INVITE_NOT_FOUND` (ไม่ leak)
  - [ ] rate limit ออก invite = 10 req/นาที ต่อ admin คนเดียว
  - [ ] ไม่มีหน้ารายการ invite ย้อนหลัง — client เก็บ invite ปัจจุบัน (ถ้ามี) ต่อ workspace ไว้ใน memory เท่านั้น หาย reload หน้า (token คืนมาครั้งเดียวจาก server จริง ๆ)
- **Refs**: API-230, API-231, TC-WS-022..024

### 5.3 ROOM — ห้องแชท

#### FR-ROOM-001 สร้าง/เปิด DM — P0 · PH1
- `POST /rooms {type:'dm', user_id}` → ถ้ามี DM ระหว่างสองคนนี้ใน ws นี้อยู่แล้ว (ตรวจจาก `dm_key`) คืนห้องเดิม `200`; ไม่มี → สร้าง `201`
- **AC**
  - [ ] สร้าง DM กับตัวเอง → `422 ROOM_DM_SELF` (ไม่รองรับ "note to self" ใน v1 → OQ-003)
  - [ ] target ไม่ใช่ member active ของ ws → `404`
  - [ ] DM ไม่มี owner, ลบไม่ได้ ซ่อนได้ (FR-ROOM-009)
  - [ ] race condition: สองคนกดสร้างพร้อมกัน → ได้ห้องเดียว (unique `dm_key` + retry)
  - [ ] อีกฝ่ายได้รับ `EVT room.created` ผ่าน `private-user`
- **ทางเข้าที่สอง**: ปุ่ม Chat 1-1 ใน profile popup จากรูปผู้ส่งในห้อง (FR-PROF-009) — เรียก `POST /rooms` เดียวกัน; `dm_key` unique ต่อ workspace (`UNIQUE(workspace_id, dm_key)`, DEC-102) ทำให้คู่เดียวกันมี DM ได้หนึ่งห้องต่อ workspace
- **Refs**: API-020, EVT-001, TC-ROOM-001..006, TC-ROOM-102..104, FR-PROF-009

#### FR-ROOM-002 สร้าง group — P0 · PH1
- `POST /rooms {type:'group', name, description?, member_ids[]}` → ผู้สร้าง = owner; member_ids ต้องเป็น member ws; ≤ `room.group.max_members`
- **AC**
  - [ ] name 1–100 ตัว trim, ห้ามว่าง
  - [ ] member_ids ว่างได้ (กลุ่มมีคนเดียว)
  - [ ] มี system message `member_added` เป็น seq แรก
  - [ ] ทุก member ได้รับ `EVT room.created`; ผู้ที่ถูกเพิ่มได้ push "คุณถูกเพิ่มเข้ากลุ่ม X"
- **Refs**: API-020, TC-ROOM-007..012

#### FR-ROOM-003 รายการห้อง — P0 · PH1
- `GET /rooms?cursor&limit=50&filter=all|unread|hidden` เรียง `last_message_at desc` (pinned ก่อน — P1) คืน `room, last_message (preview), unread_count, my_role, muted, other_user (dm)`
- unread_count = `room.last_seq - room_members.last_read_seq` (ไม่นับข้อความตัวเอง เพราะส่งเองจะ advance last_read_seq)
- **Refs**: API-021, TC-ROOM-013..016

#### FR-ROOM-004 จัดการสมาชิก group — P0 · PH1
- `POST /rooms/{id}/members {user_ids[]}`, `DELETE /rooms/{id}/members/{user_id}`
- สิทธิ์ตาม `settings.who_can_add_members` (default `everyone`); ถอดคนได้เฉพาะ owner/admin; owner ถูกถอดไม่ได้
- **AC**
  - [ ] เพิ่มคนที่อยู่แล้ว → idempotent 200 ไม่ซ้ำ ไม่มี system message
  - [ ] เพิ่มคนที่เคยออก → `left_at=NULL`, `last_read_seq` = `room.last_seq` ณ ตอนเข้า (ไม่เห็น unread เก่า แต่เลื่อนดูประวัติได้ตาม DEC-007)
  - [ ] ถอดคน → system message `member_removed`, คนนั้นได้รับ `EVT room.member_removed` และ client เอาห้องออก
  - [ ] เกิน max_members → `422 ROOM_FULL`
  - [ ] เพิ่มสมาชิกจาก UI (DEC-096): เมนู ⋯ → "เพิ่มสมาชิก" (เฉพาะ group; ซ่อนจาก member เมื่อ `who_can_add_members=admins`) เปิด dialog พิมพ์ค้นหาได้ (ชื่อ/username, server-side `q`), เลือกหลายคน (≤100/ครั้ง), คนที่อยู่ในกลุ่มแล้วขึ้น "อยู่ในกลุ่มแล้ว" และเลือกไม่ได้ (`GET /members?room_id=` เพิ่ม `in_room`)
- **Refs**: API-011, API-023..024, EVT-004..005, DEC-096, TC-ROOM-017..025, TC-ROOM-097..100, TC-WEB-ADDMEM-001..007

#### FR-ROOM-005 ออกจาก group — P0 · PH1
- `POST /rooms/{id}/leave`; owner ออกได้ก็ต่อเมื่อโอน owner ก่อน (FR-ROOM-006) หรือเป็นคนสุดท้าย (ห้องจะถูก soft delete อัตโนมัติ)
- **Refs**: API-025, TC-ROOM-026..029

#### FR-ROOM-006 โอนความเป็น owner / ตั้ง admin — P0 · PH1
- `PATCH /rooms/{id}/members/{user_id} {role}`; owner เท่านั้นที่ตั้ง owner ใหม่ (ตนเองกลายเป็น admin); owner/admin ตั้ง/ถอด admin ได้; admin ถอด admin คนอื่นไม่ได้
- **Refs**: API-026, TC-ROOM-030..034

#### FR-ROOM-007 แก้ไขข้อมูล group — P0 · PH1
- `PATCH /rooms/{id} {name, description, avatar_attachment_id, settings}`; สิทธิ์ตาม `who_can_edit_info` (default `everyone`), `settings` แก้ได้เฉพาะ owner/admin
- system message `room_renamed` / `room_avatar_changed`; broadcast `EVT room.updated`
- `avatar_attachment_id` (รูปกลุ่ม) ตามสิทธิ์เดียวกับชื่อ (`who_can_edit_info`, default `everyone` = สมาชิกทุกคนแก้ชื่อ/รูปได้) และต้องผ่านการตรวจแบบรูปโปรไฟล์ — ดู FR-PROF-008 / DEC-090 / DEC-092
- Web: เมนู ⋯ ของห้อง → "เปลี่ยนชื่อกลุ่ม / Rename group" เปิด dialog ใส่ชื่อ 1–100 ตัวอักษร (Save ปิดอยู่จนกว่าชื่อจะเปลี่ยนจริงและไม่ว่าง); ซ่อนจาก member เมื่อ `who_can_edit_info=admins`; client อื่นเห็นชื่อใหม่ทันทีผ่าน `room.updated` / system message `room_renamed` (DEC-092)
- **Refs**: API-022, EVT-002, DEC-092, TC-ROOM-035..039, TC-WEB-ROOMRENAME-001..007

#### FR-ROOM-008 ลบห้อง (owner) — P0 · PH1
- `DELETE /rooms/{id}` — group เท่านั้น; owner หรือ Workspace Admin/Owner หรือ SA
- **Behavior**: soft delete (`deleted_at`, `purge_after = +30d`), broadcast `EVT room.deleted` ทุก member, ห้องหายจากทุก client ทันที, ข้อความ/ไฟล์ยังอยู่จน purge (admin กู้คืนได้ใน 30 วัน — FR-ADM-011)
- **AC**
  - [ ] member ธรรมดา → `403 ROOM_FORBIDDEN`
  - [ ] ลบแล้วเรียก API ใด ๆ ของห้อง → `404`
  - [ ] มี confirm dialog ที่ client ต้องพิมพ์ชื่อห้องถ้า member_count > 10
  - [ ] audit `room.deleted`
- **Refs**: API-027, EVT-003, TC-ROOM-040..045

#### FR-ROOM-009 ซ่อน/เลิกซ่อนห้อง (archive ส่วนตัว) — P1 · PH2
- `POST /rooms/{id}/hide`, `POST /rooms/{id}/unhide`; ห้องที่ซ่อนไม่แสดงใน list default; มีข้อความใหม่ → unhide อัตโนมัติ
- **Refs**: API-028, TC-ROOM-046..049

#### FR-ROOM-010 ปักหมุดห้อง — P1 · PH2
- `POST /rooms/{id}/pin` / `unpin`; ≤ 10 ห้อง; เรียงบนสุด
- **Refs**: API-029, TC-ROOM-050..052

#### FR-ROOM-011 ข้อมูลห้อง & สมาชิก — P0 · PH1
- `GET /rooms/{id}` (รวม settings, my_role, member_count), `GET /rooms/{id}/members?cursor` (role, presence, joined_at)
- **Refs**: API-030..031, TC-ROOM-053..055

#### FR-ROOM-012 ห้องลับ (secret room — หมดอายุอัตโนมัติ) — P0 — DEC-056
- ผู้สร้างห้องเลือก secret ได้ทั้ง DM และ group พร้อม `expiry_days` จำนวนเต็ม 1..30 นับจากจุดสร้าง (`secret_expires_at = created + expiry_days` คงที่ แก้ไม่ได้)
- `POST /rooms {type, ..., secret: true, expiry_days}` — `secret=false`/ไม่ส่ง → ห้องปกติทุกประการ; `expiry_days` ห้ามส่งเมื่อไม่มี `secret:true`
- **Secret DM แยกจาก DM ปกติ**: `dm_key` ของ secret อยู่ namespace ของตัวเอง (`secret:` prefix) — DM ปกติคู่เดียวกันยัง dedupe ตามเดิม, secret DM dedupe ใน namespace ตัวเองขณะยังไม่หมดอายุ; หมดอายุแล้วสร้างใหม่ได้ (job ไปตัด row เก่าที่ครอง unique key ก่อน insert ซ้ำ)
- **ที่จุดหมดอายุ (`secret_expires_at <= now()`) เซิร์ฟเวอร์ปฏิเสธทันทีทุกช่องทาง** ก่อน scheduler ขึ้นทำงาน: room detail/members/messages/reactions (API-237..239)/read/read-status/notes/pins/typing/edit/delete/leave/patch → `410 ROOM_EXPIRED`; call start/join + media auth + `private-room.{rid}` channel → deny; room list / unread badge / mentions / search ไม่แสดงผล; attachment metadata refresh (`GET /attachments/{id}`) → `410`, direct signed URL (`GET /attachments/{id}/file/{variant}`) → `404`; admin ก็ถูกปฏิเสธเช่นกัน (expiry สูงกว่า role)
- **Presigned URL capping**: S3/local presigned GET ของ attachment ที่ผูกกับห้องลับถูกหรี่อายุไม่เกิน `secret_expires_at` ณ ตอนออก URL — URL ที่ออกหลัง bind ไม่มีชีวิตเกินห้อง; URL ที่ออกก่อน bind (ช่วง composer รอ `attachment.ready`) คงอายุปกติ ≤60 นาที — ข้อจำกัดแบบ bounded ตาม DEC-056
- **Cleanup (`ExpireSecretRooms` ทุกนาที)**: จบ call ค้าง (persist ก่อนแตะ SFU — SFU ล่มไม่บล็อก purge), broadcast `EVT room.deleted` (scalar snapshot — ไม่พึ่ง model rehydration หลัง hard delete; ห้องที่ถูก soft delete ไปแล้วไม่ broadcast ซ้ำ), mark attachments `deleted_at` + dispatch `PurgeAttachmentFiles` ทันที (ไม่รอหน้าต่าง 24 ชม. ของ moderator), hard delete room/messages/members/notes ผ่าน FK cascade, audit `room.secret_expired`; รวมห้องลับที่ถูก soft delete ไว้ด้วย (expiry สูงกว่าหน้าต่างกู้คืน 30 วัน)
- **Client**: room creator มี toggle + เลือก 1..30 วัน พร้อมคำอธิบายชัดเจนว่า "secret = หมดอายุ ไม่ใช่ E2EE" และข้อจำกัด backup ปกติ; หัวห้อง/list แสดง 🔒 + วันหมดอายุ; ได้รับ `EVT room.deleted` หรือเจอ `410 ROOM_EXPIRED` → เอาห้องออก + ลบ message cache ในเครื่อง (offline cache) + ออกจากห้องที่เปิดอยู่; outbox entry ของห้อง fail ทันที (4xx)
- **AC**
  - [ ] `expiry_days` 0/31/ไม่ใช่จำนวนเต็ม/ส่งโดยไม่มี `secret` → `422`; ขอบ 1 และ 30 ผ่าน
  - [ ] วินาทีสุดท้ายก่อน expiry ใช้ได้ปกติ; ณ จุดหมดอายุทุก endpoint → `410 ROOM_EXPIRED`
  - [ ] secret DM กับ DM ปกติคนเดียวกันเป็นคนละห้อง อยู่ร่วมกันได้; DM ปกติ dedupe ไม่กระทบ
  - [ ] หลัง expiry: room row หาย, messages/members/notes หาย, attachment ถูก mark + queue ลบไฟล์, audit มีแถว, ห้องปกติไม่ถูกแตะ
  - [ ] ห้องปกติ (ไม่ secret) พฤติกรรมไม่เปลี่ยนทุกอย่าง รวมถึงหลัง travel ข้ามปี
- **Refs**: API-020, EVT-003, TC-ROOM-070..082

### 5.4 PROFILE — โปรไฟล์ผู้ใช้

#### FR-PROF-001 ดู/แก้โปรไฟล์ตนเอง — P0 · PH1
- `GET /me`, `PATCH /me {display_name, locale, timezone}`; avatar ผ่าน upload flow `kind=avatar` แล้ว `PATCH /me {avatar_attachment_id}`
- display_name 1–80 ตัว; เปลี่ยนแล้ว broadcast `EVT user.updated` ไปทุก workspace channel ที่ตนอยู่
- username แก้ไม่ได้ (admin เท่านั้น)
- **Refs**: API-008..009, EVT-022, TC-PROF-001..005

#### FR-PROF-006 รูปโปรไฟล์ของตนเอง (ภาพนิ่งหรือ GIF เคลื่อนไหว) — P1
- สมาชิกทุกคนเปลี่ยน/ลบรูปโปรไฟล์ของตนเองได้: web เปิดจากเมนูบัญชี (avatar ของตน) → "เปลี่ยนรูปโปรไฟล์ / Change profile photo" → dialog แสดงรูปปัจจุบันขนาดใหญ่, drop zone + ปุ่มเลือกไฟล์ + วางจาก clipboard
- ภาพนิ่ง (jpeg/png/webp): client ครอปเป็นสี่เหลี่ยมจัตุรัส (ลาก/pinch/wheel/ลูกศรเพื่อเลื่อน, slider + / − เพื่อซูม 1–4×, วงกลมแสดงผลลัพธ์จริง) → canvas → webp ด้านยาว ≤1024px ไม่ขยายภาพเล็ก; GIF: **ไม่ผ่าน canvas** (จะเสีย animation) — อัปโหลด byte เดิม, preview เคลื่อนไหวในวงกลมพร้อมคำอธิบายว่า GIF ถูกครอปตรงกลางอัตโนมัติ
- ตรวจฝั่ง client ก่อนอัปโหลด (UX เท่านั้น server ตรวจซ้ำ): mime jpeg/png/webp/gif, ขนาด ≤ `upload.avatar.max_bytes` (5 MB), ถอดรหัสภาพได้ — ข้อความผิดพลาดภาษาคน th/en
- อัปโหลดผ่าน flow เดิม (API-060 `kind=avatar` → PUT พร้อม progress → complete → รอ `ready`) แล้ว API-009 `PATCH /me {avatar_attachment_id}`; ลบรูป = `PATCH /me {avatar_attachment_id: null}` หลังยืนยัน
- ทุก payload ที่มีผู้ใช้ส่ง `avatar: {sm, md, animated|null} | null` (sm/md = webp thumb นิ่ง — เฟรมแรกของ GIF, animated = ต้นฉบับ GIF เท่านั้น); URL เซ็นด้วย expiry ปัดเป็นชั่วโมง (DEC-088) จึงเหมือนเดิมทุก refetch ในชั่วโมงเดียวกัน
- แสดงผล: component `Avatar` เดียว (web `Visual.tsx`) — วงกลม object-fit cover, initials อยู่ใต้รูป (ไม่มี layout shift, รูปเสีย/หายกลับเป็น initials), `loading=lazy decoding=async`; `prefers-reduced-motion` → แสดง `sm` นิ่งแทน GIF
- realtime: EVT-087 บน workspace channel → client refetch รายชื่อ/ห้อง/ข้อความ และ re-stamp sender ของทุกแถวที่โหลดไว้ (`MessageStore.updateSenders`); EVT-086 บน private-user → แท็บอื่นของตนดึง `/me` ใหม่
- **ไม่มี** avatar URL ใน push/FCM (DEC-087)
- **Refs**: API-009, API-060, EVT-086, EVT-087, DEC-088, TC-PROF-006..019, TC-CORE-AVATAR-001..009, TC-WEB-AVATAR-001..010

#### FR-PROF-007 รูปโปรไฟล์ในสายโทรและ public meeting — P1
- ใช้กับ 1:1 (DM) call, group room call และ public meeting (FR-CALL-*, FR-MEET-*) — renderer เดียวกัน (`MediaPanel`)
- API: join token ของ LiveKit (CallService join / MeetingService join) มี claim `metadata` มาตรฐาน = JSON string `{"avatar": {sm, md, animated|null} | null}` **เท่านั้น** (ไม่มี user id/email); สมาชิกไม่มีรูปและ guest ของ public meeting (user_id null) → `{"avatar":null}`; URL ที่เซ็นใน token มีอายุ ≥ token (`AvatarUrls::for($attachment, $expiresAt)`: start of hour + `calls.token_ttl` + 2 h, ยังปัดเป็นชั่วโมง) (DEC-089)
- API: call object (`GET /calls`, ringing) เพิ่ม `caller_avatar` (รูปของ `started_by`) และ `peer_avatar` (DM เท่านั้น — อีกฝ่ายจากมุมผู้ดู, group = null); eager-load ไม่มี N+1; ไม่ใส่ avatar ใน push (DEC-087)
- Web tile (grid, focus stage, thumbnail strip) เมื่อไม่มีกล้อง (ปิด/mute/voice call): รูปวงกลมใหญ่กึ่งกลาง tile ผ่าน `Avatar` (md, GIF เคลื่อนไหวเว้นแต่ `prefers-reduced-motion`, initials เมื่อไม่มีรูป/guest/รูปเสีย), ชื่ออยู่ใต้รูป (tile เตี้ย ≤96 px แสดงรูปอย่างเดียว), speaking indicator เป็นวงแหวนรอบรูปแทนขอบ tile; ขนาดรูปอิง container ของ tile (cq units) จึงเป็นวงกลมกึ่งกลางไม่ล้น tile ทุกขนาด; เปิดกล้องแล้วยังเป็น video ของ LiveKit ตามเดิม
- metadata อ่านด้วย `parseParticipantAvatar` (chat-core, ไม่ throw, รับเฉพาะ URL http(s) แบบ absolute) และอ่านใหม่เมื่อ `ParticipantMetadataChanged`
- Incoming call banner แสดงรูปผู้โทร (badge ประเภทสาย, มือถือ: ปุ่มขึ้นแถวที่สอง); header ของ DM call แสดงรูปอีกฝ่าย, group call คงเดิม
- ข้อจำกัด: เปลี่ยนรูประหว่างสายจะเห็นหลัง reconnect/rejoin (FR-CALL-009 ออก token ใหม่) เท่านั้น
- **Refs**: DEC-089, FR-PROF-006, FR-CALL-007, FR-CALL-009, FR-MEET-005, TC-CALL-043..045, TC-MEET-012 (API), TC-CORE-AVATAR-010..012, TC-WEB-CALLAVATAR-001..010

#### FR-PROF-008 รูปกลุ่ม (group photo) — P1
- เฉพาะห้อง `group`: สมาชิกทุกคนตั้ง/เปลี่ยน/ลบรูปกลุ่มได้ (DEC-092 — แก้ DEC-090) ตามสิทธิ์เดียวกับชื่อ: ผ่านเสมอเมื่อ `who_can_edit_info=everyone` (default); ถ้าห้องตั้ง `who_can_edit_info=admins` เฉพาะ owner/admin (รวม ws admin) ที่ทำได้ ส่วนสมาชิกทั่วไปได้ `403 ROOM_FORBIDDEN`; บังคับเมื่อ id เปลี่ยนจริงเท่านั้น
- อัปโหลดผ่าน flow เดิม (API-060 `kind=avatar` → complete → `ready`) แล้ว `PATCH /rooms/{id} {avatar_attachment_id}` (API-022); id ต้องเป็นของผู้เรียก + `kind=avatar` + `ready` มิฉะนั้น `422 AVATAR_INVALID`; `null` = ลบรูป; รองรับภาพนิ่งและ GIF (กติกา/ขนาดเดียวกับ FR-PROF-006)
- ทุก room payload (`GET /rooms`, `GET /rooms/{id}`, `POST /rooms`, `PATCH /rooms/{id}`) มี `avatar: {sm, md, animated|null} | null` (batch, ไม่มี N+1); room แบบ DM คง `avatar` = null (ใช้ `other_user.avatar`)
- เมื่อรูปเปลี่ยนจริง: system message `room_avatar_changed` + EVT-002 (ไม่มี URL); client อื่นรีเฟรชรายการ/หัวห้อง; ไม่มีรูปใน push (DEC-087)
- Web: เมนู ⋯ ของห้อง → "เปลี่ยนรูปกลุ่ม / Change group photo" และคลิกรูปกลุ่มที่หัวห้อง (สมาชิกทุกคน; ซ่อนจาก member เมื่อ `who_can_edit_info=admins`) เปิด `AvatarEditor` โหมดห้อง; แสดงรูปในรายการห้อง, หัวห้อง และ ForwardDialog
- **Refs**: API-022, API-060, EVT-002, DEC-090, DEC-092, DEC-088, FR-ROOM-007, FR-PROF-006, TC-ROOM-083..096, TC-WEB-ROOMAVATAR-001..010

#### FR-PROF-009 โปรไฟล์ popup จากรูปผู้ส่ง + ปุ่มแชท 1-1 — P1 (DEC-101)
- คลิก avatar หรือชื่อผู้ส่งข้างข้อความในห้อง group → modal dialog โปรไฟล์ (รูป, ชื่อ, @username, สถานะ online/offline และบทบาทในห้อง owner/admin เมื่อมี roster) + ปุ่ม **Chat 1-1** (ไม่มี endpoint ใหม่)
- ปุ่มเปิด DM ปกติที่มีอยู่แล้วจาก room list (ไม่เรียก API) มิฉะนั้น `POST /rooms {type:'dm'}` (200/201 ไป DM เหมือนกัน) แล้ว refresh room list; ไม่ใช่ secret DM เสมอ
- **AC**
  - [ ] ไม่มี trigger ในห้อง DM และบนข้อความของตนเอง; แถวต่อเนื่อง (grouped) ไม่โฟกัสได้; AI bot (`AI_BOT_USERNAME`) กดไม่ได้
  - [ ] ผู้ส่งที่ถูก deactivate กดได้ — `404` แสดง "ไม่สามารถแชทกับบัญชีนี้ได้" และซ่อนปุ่ม; `403`/network/อื่น ๆ แสดงข้อความและกดซ้ำได้; `ROOM_DM_SELF` แสดง "นี่คือคุณ"
  - [ ] ดับเบิลคลิกส่งได้ POST เดียว; ปิด popup ระหว่างรอ/เปลี่ยน workspace → ไม่ navigate
  - [ ] <=760px เป็น bottom sheet และแสดง avatar 24px (เดิมซ่อน); a11y: ปุ่มจริง ชื่อ `profile.open`, focus ที่ปุ่ม DM, Escape ปิด, focus กลับที่ trigger, reduced motion
  - [ ] strings `profile.*` ครบทั้ง th และ en
- **Mobile (Expo)**: ทำงานเหมือนกันในห้องที่ไม่ใช่ DM — แตะ avatar (28px, ใหม่; เดิมไม่มีรูปในห้อง) หรือชื่อผู้ส่ง → bottom sheet โปรไฟล์ + ปุ่ม Chat 1-1 (`router.push` เข้า DM เพื่อให้ Back กลับกลุ่ม); ตรรกะ DM อยู่ใน `src/profile/dm-flow.ts` (`ProfileDmFlow`: DM ที่มีในแคช room list → ไม่เรียก API, มิฉะนั้น `POST /rooms` ครั้งเดียว, ปิด sheet/เปลี่ยนห้อง-workspace ระหว่างรอ → ไม่ navigate); ชนิดห้องมาจากแคช room list แล้ว fallback `GET /rooms/{id}` (ไม่ทราบชนิด = ไม่มี trigger); roster (`GET /rooms/{id}/members`) โหลดเมื่อเปิด sheet และเก่ากว่า 30 วินาที; ไม่มีแถว grouped บน mobile จึงไม่มี AC เรื่อง grouped; ยังไม่ได้ทดสอบบนอุปกรณ์จริง
- **Refs**: FR-ROOM-001, FR-PROF-006, DEC-101, TC-CORE-PROFPOP-001..005, TC-WEB-PROFPOP-001..017, TC-MOB-PROFPOP-001..011

#### FR-PROF-002 สถานะข้อความ (status text) — P2
- ออกแบบ column `status_text`, `status_emoji`, `status_expires_at` ไว้ ยังไม่ทำ UI

### 5.5 MSG — ข้อความ

#### FR-MSG-001 ส่งข้อความ text — P0 · PH1
- `POST /rooms/{id}/messages {client_message_id (uuid v4), body?, attachment_ids?[], reply_to_message_id?}` ต้องมี body หรือ attachment อย่างน้อยหนึ่ง
- **Behavior**: ใน transaction: lock room row → `seq = last_seq + 1` → insert → update `rooms.last_seq/last_message_id/last_message_at` → sender `last_read_seq = seq` → unhide ห้องให้ทุก member ที่ซ่อนไว้ → commit → broadcast `EVT message.created` → dispatch `NotifyMessage`
- **AC**
  - [ ] body > `message.max_length` → `422 MSG_TOO_LONG`
  - [ ] body ว่างและไม่มี attachment → `422 MSG_EMPTY`
  - [ ] body ถูกเก็บเป็น plain text; client render markdown-lite (bold/italic/code/link) และ escape HTML เสมอ
  - [ ] ส่ง `client_message_id` ซ้ำ (จาก sender เดิม ห้องเดิม) → คืนข้อความเดิม `200` ไม่สร้างใหม่ (idempotent)
  - [ ] ผู้ส่งไม่ใช่ member ของห้อง (left/removed) → `403 ROOM_NOT_MEMBER`
  - [ ] ห้องถูกลบ → `404`
  - [ ] seq ต่อห้องไม่ซ้ำและไม่ข้าม แม้ส่งพร้อมกัน 50 request (load test)
  - [ ] response ≤ 300 ms p95 (NFR-PERF-001)
- **Edge**: user `suspended` ระหว่างพิมพ์ → 403 และ client แสดง "บัญชีถูกระงับ"; ข้อความมีแต่ whitespace → ถือว่าว่าง
- **Refs**: API-040, EVT-010, TC-MSG-001..012

#### FR-MSG-002 ส่งภาพ / วิดีโอ / ไฟล์ — P0 · PH2
- ใช้ `attachment_ids[]` ที่ status=`ready` (หรือ `processing` — ยอมให้ส่งได้ทันที และ client โชว์ spinner จนกว่า `attachment.ready`); ≤ `message.max_attachments`
- `type` ของ message: ทุกตัวเป็น image → `image`; ทุกตัวเป็น video → `video`; อื่น ๆ/ผสม → `file`
- **AC**
  - [ ] attachment ที่ uploader ไม่ใช่ตัวเอง หรือ workspace ไม่ตรง หรือถูกใช้ในข้อความอื่นแล้ว → `422 MSG_ATTACHMENT_INVALID`
  - [ ] attachment `failed` → 422
  - [ ] preview ใน room list: `📷 รูปภาพ`, `🎬 วิดีโอ`, `📎 ชื่อไฟล์`
- **Refs**: API-040, TC-MSG-013..018

#### FR-MSG-003 อ่านประวัติข้อความ (pagination) — P0 · PH1
- `GET /rooms/{id}/messages?before_seq=&after_seq=&limit=50` (max 100) — cursor by seq; default ล่าสุด 50 รายการ; คืน `messages[]` เรียง seq asc + `has_more_before/after`
- รวม sender (id, display_name, avatar), attachments (พร้อม signed URLs), reply_to (snippet), edited_at, deleted placeholder
- **AC**
  - [ ] member ที่เข้าห้องภายหลังเห็นประวัติทั้งหมด (DEC-007) แต่ `unread` เริ่มนับจากตอนเข้า
  - [ ] ข้อความที่ถูกลบยังถูกคืนมาใน list (เพื่อรักษาลำดับ seq) ในรูป object เดิมแต่ `body=null, attachments=[], deleted_at` มีค่า → client render placeholder
  - [ ] ตอบภายใน 200 ms p95 สำหรับห้อง 100k ข้อความ (index `(room_id, seq)`)
- **Refs**: API-041, TC-MSG-019..024

#### FR-MSG-004 Reply / Quote — P1 · PH2
- `reply_to_message_id` ต้องเป็นข้อความในห้องเดียวกัน; แสดง quote (sender + 100 ตัวอักษรแรก หรือ "รูปภาพ"); กด quote → scroll ไปข้อความต้นทาง; ต้นทางถูกลบ → แสดง "ข้อความถูกลบ"
- **Refs**: TC-MSG-025..028

#### FR-MSG-005 แก้ไขข้อความ — P0 · PH2
- `PATCH /messages/{id} {body}` — sender เท่านั้น; ภายใน `message.edit_window_minutes`; แก้ได้เฉพาะ body (attachment แก้ไม่ได้); ข้อความ system/deleted แก้ไม่ได้
- **Behavior**: เก็บ body เดิมลง `message_edits`, `edited_at=now, edit_count++`, broadcast `EVT message.updated`, re-parse mentions (PH2)
- **AC**
  - [ ] คนอื่นแก้ → `403`; เกินเวลา → `422 MSG_EDIT_WINDOW_EXPIRED`; body ว่างและไม่มี attachment → 422
  - [ ] client แสดง "(แก้ไขแล้ว)" ; กดดูเวลาแก้ไขล่าสุด
  - [ ] แก้แล้ว **ไม่ส่ง push ใหม่** และไม่เปลี่ยน unread
  - [ ] ถ้าเป็น last_message ของห้อง → preview ใน room list เปลี่ยนตาม
- **Refs**: API-042, EVT-011, TC-MSG-029..036

#### FR-MSG-006 ลบข้อความ — P0 · PH2
- `DELETE /messages/{id}` — sender (`delete_reason=sender`, ไม่จำกัดเวลา) หรือ room owner/admin หรือ WA/SA (`moderator`)
- **Behavior**: soft delete, `body=NULL`, unlink attachments → queue ลบไฟล์ใน 24 ชม. (กู้ได้ใน 24 ชม. โดย admin), broadcast `EVT message.deleted`; ทุก client แทนด้วย placeholder "ข้อความถูกลบ" (แสดง "ลบโดยผู้ดูแล" ถ้า moderator)
- **AC**
  - [ ] ลบซ้ำ → 200 idempotent
  - [ ] ข้อความที่ถูกลบยังคง seq (ไม่ทำให้ pagination พัง)
  - [ ] ลบ last_message → room preview เปลี่ยนเป็นข้อความก่อนหน้าที่ไม่ถูกลบ (query ใหม่)
  - [ ] unread ของคนอื่นไม่ลด (เพื่อความง่าย — DEC-008) แต่ client ไม่นับ placeholder เป็น "ใหม่" ถ้า seq ≤ ที่เห็นแล้ว
  - [ ] audit เฉพาะกรณี moderator
- **Refs**: API-043, EVT-012, TC-MSG-037..044

#### FR-MSG-007 System messages — P0 · PH1
- ประเภท: `room_created`, `member_added`, `member_removed`, `member_left`, `owner_transferred`, `room_renamed`, `room_avatar_changed`, `member_deactivated`, `call_started` (FR-CALL-010)
- ส่งแบบ realtime หลัง commit เหมือนข้อความปกติ (EVT-010 + room.activity) แต่ไม่ส่ง push (DEC-091)
- sender_id=NULL, `system_event` เก็บ actor/targets; client render จาก template i18n; ไม่ push, นับ unread? → **ไม่นับ** (client กรอง type=system ออกจาก unread badge; server คำนวณ unread จาก seq ที่ไม่ใช่ system ผ่าน `rooms.last_user_seq` — เพิ่ม column นี้)
- **Refs**: TC-MSG-045..048

#### FR-MSG-008 Mention @user — P1 · PH2
- client ส่ง body มี `@username`; server parse → `message_mentions`; `@all` (owner/admin เท่านั้นในห้อง > 20 คน); คนที่ถูก mention ได้ push แม้ห้อง mode=`mentions`; `GET /me/mentions?cursor`
- **Refs**: API-044, TC-MSG-049..054

#### FR-MSG-009 Message ordering & sync — P0 · PH1
- client เรียงด้วย `seq` เสมอ (ไม่ใช่ `created_at`); เมื่อ reconnect: ต่อห้องที่เปิดอยู่ยิง `after_seq=<max seq ที่มี>`; ต่อ workspace ยิง `GET /sync?since=<iso timestamp>` (API-050) เพื่อรับ rooms ที่เปลี่ยน (last_message, deleted, membership) แล้วค่อยโหลดข้อความห้องที่ unread
- **AC**
  - [ ] ข้อความที่ได้จาก WS มี seq กระโดด (เช่นมี 10 แล้วได้ 12) → client ต้องยิง `after_seq=10` มาเติมช่องว่างก่อน render 12 (gap detection ใน `chat-core`)
  - [ ] ข้อความซ้ำ (WS + REST) → dedupe ด้วย `id`
- **Refs**: API-050, TC-CORE-001..008

#### FR-MSG-010 Forward / Pin message / Reactions / Link preview — P2
- สร้าง schema ไว้ (Section 4) ; ไม่ทำใน v1 — **ยกเว้น** Forward (→ FR-MSG-011, DEC-083) และ Pin (→ FR-PIN-001, DEC-048) ที่ทำแล้ว; Reactions / Link preview ยังเป็น P2 — **Reactions ถูกแทนที่โดย FR-MSG-012 (DEC-098)**; **Link preview ถูกแทนที่โดย FR-MSG-013 (DEC-100)**

#### FR-MSG-012 Message reactions (Telegram-style) — P1 (DEC-098)
- Any member may react to a message (text / image / video / file, including AI- and bot-authored ones) with **one emoji per user per message**. Picking a different emoji **replaces** the old one; picking your current emoji again removes it. Presets (client constant `REACTION_PRESETS` in `packages/shared`): 👍 ❤️ 😂 😮 🙏 — plus **any Unicode emoji** from an in-house picker. Not uploaded/custom-image emoji ("Custom emoji" stays in Appendix C).
- `PUT /rooms/{roomId}/messages/{messageId}/reactions {emoji}` (API-237) sets/replaces, `DELETE …` (API-238) removes — both idempotent, both answer **200** `{message_id, reactions:[{emoji,count}], my_reaction}` so the client reconciles from the response. `GET …` (API-239) lists reactors per emoji (≤ 100 users/emoji, ordered by display name; former members' reactions still count and list).
- **Shape**: messages gain `reactions:[{emoji,count}]` (count DESC, emoji ASC by code point — deterministic, chips never reshuffle) and `my_reaction: string|null`. They appear **only in viewer-scoped REST responses** (history list incl. around/after, send, edit, pins list); a deleted message always reads `reactions:[]`, `my_reaction:null`. They are **never** in EVT-010/011/012 or streamed bot frames (events are broadcast to everyone and carry no per-viewer data). One grouped query per page.
- **Validation**: the stored value is ONE grapheme cluster that is a well-formed emoji, ≤ 32 chars, anchored `\A…\z`: a flag pair, a keycap, a tag flag (🏴 + tag letters/digits + cancel tag), or pictographs joined by ZWJ where each carries at most ONE of VS16 or a skin tone — so a ZWJ not followed by a pictograph, `👍`+combining mark, `👍`+stray tag, doubled VS16, a lone skin tone and `☝`+VS16+tone are rejected rather than stored as a look-alike second chip (a ZWJ at the very edge of the string never reaches the validator over HTTP: Laravel's `TrimStrings` strips it first, so it lands as the plain emoji — still one chip); canonicalised so `❤` and `❤️` are one value (`422 REACTION_INVALID` otherwise). Clients mirror the canonicalisation (`canonicalReactionEmoji`) so a picker value without VS16 still matches the stored one and the second tap removes it. ≤ 20 distinct emoji per message (`422 REACTION_LIMIT`, evaluated under the message-row lock; joining an existing emoji is always allowed).
- **Guards**: caller must be a current member (`403 ROOM_NOT_MEMBER`; expired secret room → `410 ROOM_EXPIRED`, active secret rooms allowed); message must belong to the room and be non-deleted (else `404`); system messages → `422 REACTION_INVALID`. Throttle `message-react` 120/min per user.
- **Realtime**: EVT-089 `message.reactions_changed` after commit, only when state actually changed. **No push, no unread change, no notification** to the message author in v1 (Telegram does notify — recorded as a known gap in DEC-098).
- **Client**: `packages/chat-core` owns the logic (`toggleReaction`, `reactToMessage`, `applyReactionsChanged`): optimistic update, a per-message in-flight guard (REST pages/events cannot clobber it; extra taps are dropped), reconcile from the response, rollback on error. A REST page requested BEFORE a reaction response landed cannot overwrite that newer summary — the latest-page, older-page and gap-fill merges all pass the request's start time (`mergePage`/`add`/`fillDelivered`/`confirmClientMessage(…, fetchedAt)`), and so do the viewer's own send response (`Outbox.onDelivered(entry, message, fetchedAt)`, stamped before the POST) and edit response; a page requested after it can overwrite, and a realtime event never does (events carry no reaction keys). Every REST-derived summary write goes through `insert` (page/send/edit/gap-fill merges) or `replace(messages, fetchedAt)` (initial load), which both apply that rule (a REST tombstone always wins and clears the summary, even over a pending tap); events and taps go through `setReactions`; and the counts refetch after a withheld event is version-checked (`reactionVersion`, bumped by each of those writes), so an older GET snapshot never overwrites a summary written while it was in flight. Events withheld during a request keep their counts; after a SUCCESSFUL request the refetch is skipped only when EVERY withheld snapshot equals the response (our own echo), so a tap normally costs no extra GET while another actor's change (or an out-of-order echo) still triggers one; after a failed request any withheld event refetches. Web: chips inside the bubble (own chip highlighted, tap toggles), the ☺ hover trigger + quick bar with the 5 presets + "+" picker, who-reacted popover (right-click / long-press / Shift+F10 on a chip, or "ผู้ที่รีแอ็กชัน" in the actions sheet). The ☺ trigger shows only for a fine pointer AND a viewport wider than 600 px (it appears on hover of the whole message row, like the ⋯ toggle); on touch or ≤ 600 px reactions go through the actions sheet's preset row. The picker searches Thai + English keywords and accepts a pasted/typed single emoji (flag, keycap, skin tone) that is not in its list. Expo gets types and the event name only (no UI).
- **AC**
  - [ ] set / replace / remove / idempotent, event only on real change (TC-MSG-072, 073)
  - [ ] EVT-089 payload has no per-viewer data; message events omit reaction keys (TC-MSG-074)
  - [ ] validation + canonicalisation (TC-MSG-075); 20-distinct cap (TC-MSG-076)
  - [ ] membership / room scope / deleted / system / expired secret guards (TC-MSG-077, 078)
  - [ ] reactor list and ordering (TC-MSG-079, 080); tombstones and send/edit/pins overlay (TC-MSG-081); fixed query count (TC-MSG-082); auth (TC-MSG-083)
  - [ ] chat-core optimistic/rollback/merge behaviour (TC-CORE-REACT-001..005); web UI (TC-WEB-REACT-001..)
- **Refs**: API-237..239, EVT-089, DEC-098, TC-MSG-072..083, TC-CORE-REACT-001..005, TC-WEB-REACT-001..

#### FR-MSG-013 Link cards in chat: ticket, meeting, external preview — P1 (DEC-100)
- **Model**: a link is just text. A message body that contains a URL is upgraded to a **card by the client**, under the body; there is **no new message type, no `metadata`, no server change to send/edit/forward/search/push**. Deleting or editing the message away removes the card; a forwarded copy shows the same card; mobile shows a clickable URL. **ONE card per message**: the first link in body order that is card-worthy (fenced/inline code is skipped).
- **Grammar** (single implementation: `packages/chat-core/src/link-cards.ts`, `classifyLink(href, appOrigins)` / `extractLinkCards(body, appOrigins, max=1)`): ticket `{APP_ORIGIN}/board/{ULID}` optionally `?ws={slug}` (ULID case-insensitive, `ws` = `[a-z0-9][a-z0-9-]{0,62}`, no other params); meeting `{APP_ORIGIN}/meet/{64 lowercase hex}`. App origins = the current web origin plus the optional `VITE_APP_ORIGINS` list. Any other path on an app host (**`/support/*`, `/join/*`**, …) and any URL on an app hostname with another scheme/port is `internal-plain`: a plain clickable link, **never carded, never fetched** (those links are bearer capabilities). userinfo URLs are never carded/previewed. Everything else http(s) is `external`.
- **Ticket card** (API-240): slim read-only payload (key, title, lane name/colour/done, priority, assignee, due); hydrated per viewer with the link's `ws` slug as `X-Workspace-Id` (never "try all workspaces"); lazy near the viewport, deduped per ticket, refetched on `board.changed` (EVT-064, no payload change, ref-counted listener per workspace, 400 ms debounce, target < 2 s), 30 s in-viewport poll and focus refetch. 403 / 404 / unknown `ws` render the SAME "Ticket unavailable" (no distinction, no title); offline with cached data shows a stale marker. Click → `/board/{id}?ws={slug}`.
- **Meeting card**: existing unauthenticated `GET /public-meetings/{code}` (title, expiry, capacity); **Join opens `/meet/{code}` in a NEW tab** (the lobby lives outside the call providers). 410 → "Meeting ended", 404 → "Meeting not found" (Join disabled), 503 / other error → plain link. "Full" cannot be shown (the lobby has no participant count).
- **External preview card** (API-241, **DEC-100**): `GET /link-preview?url=` (authenticated, workspace member, SSRF-guarded server fetch, cached globally: ready 24 h, none 1 h, pending 60 s). Plain-text title/description/site name and an image that is **re-encoded and stored by us** (never hotlinked, no SVG). Upstream problems are never errors: blocked IP, DNS failure, timeout, non-HTML, oversize, parse failure → `{status:'none'}` (the client shows only the plain link). Pending is polled 1.5 s / 3 s / 6 s then dropped. The endpoint refuses app/ticket/meeting/`/support`/`/join` URLs (`422 LINK_PREVIEW_INVALID`, defence in depth) and URLs with a token-looking path/query segment (≥ 32 chars of `[A-Za-z0-9_-]` or 64 hex) → `none`. Kill switch `link_preview.enabled` (SettingsService, default true; false → `none`, nothing fetched); ops deny list `link_preview.blocked_hosts`. Throttles: `link-preview` 60/min/user, plus an uncached-fetch budget 20/min/user and 300/min/workspace.
- **Room list / push / search**: unchanged server side (they show the URL). The web room list swaps a ticket/meeting URL for the label `room.previewTicket` / `room.previewMeeting`; **no ticket content ever enters the message body, notifications, room preview or the persisted room cache**.
- **Never inside `Markdown`**: cards are rendered by `MessageItem` under the body, so AI chat, tickets and the public visitor surfaces (which share `Markdown`) can never trigger an authenticated card request.
- **AC**
  - [ ] grammar incl. look-alike hosts, userinfo, `/support` & `/join` internal-plain, uppercase ULID, extra params, code fences (TC-CORE-069..072); return-path whitelist (TC-CORE-073); URL builder (TC-CORE-074); room-list label (TC-CORE-075)
  - [ ] API-240 slim payload, scoping, throttle (TC-KAN-016..020); API-241 validation, internal refusal, cache/lock, kill switch, token skip (TC-MSG-084..090)
  - [ ] SSRF fetcher: every blocked range, mixed A/AAAA, redirects per hop, DNS pinning, caps, parser, image pipeline (TC-MSG-091..097); job (TC-MSG-098); lobby shape unchanged (TC-MEET-CARD-001)
  - [ ] web cards and states (TC-WEB-LINK-001..012); client endpoints (TC-API-CLIENT-CARD-001)
- **Refs**: API-240..241, EVT-064, DEC-100, FR-KAN-007, TC-MSG-084..098, TC-KAN-016..020, TC-CORE-069..075, TC-API-CLIENT-CARD-001, TC-WEB-LINK-001..012

#### FR-MSG-011 Forward messages to other rooms — P1 · PH4 (DEC-083)
- `POST /messages/forward {client_forward_id (uuid), source_room_id, message_ids[] (1..message.forward_max_messages), room_ids[] (1..message.forward_max_rooms)}` (API-047). Each target room receives a **new** message per source message, in source `seq` order, sent **by the forwarder**, carrying `forwarded_from = {sender_id, display_name, message_id, room_id, created_at}` of the ORIGINAL author (Telegram behaviour). Forwarding an already-forwarded message keeps its original `forwarded_from` (chain collapses to the first author). `display_name` is a snapshot taken at forward time.
- Body is copied verbatim; `reply_to` is dropped; the copy creates **no** `message_mentions` rows and never triggers the room AI bot. Every attachment is copied to **new storage objects** (original + every derived key) under a new attachment row owned by the forwarder — never shared — so deleting/expiring the source cannot remove the forwarded file and vice versa.
- **Guards** (all validated before anything is written): forwarder must be a current member of the source room (`403 ROOM_NOT_MEMBER`); every target must be a non-deleted, non-expired room in the same workspace where the forwarder is a current member (any failure → uniform `404`, like API-111); every source message must belong to `source_room_id`, be non-deleted and non-system, and every attachment must be `ready` (else `422 MSG_FORWARD_INVALID`); an **active secret source room is refused** (`422 MSG_FORWARD_INVALID`) — its content is promised to disappear at expiry (FR-ROOM-012); forwarding **into** a secret room is allowed (the copy expires with that room).
- **Integrity**: a forwarded message cannot be edited (`422 MSG_NOT_EDITABLE`) — editing under "Forwarded from X" would attribute fabricated text to X. Delete works as for any own message.
- **Idempotency / partial failure**: each copy's `client_message_id` is `uuid5(client_forward_id, "<source_message_id>:<target_room_id>")`; replaying the same request creates nothing new. Targets commit independently (one API-040 write transaction each, no cross-room lock); the response lists `failed_room_ids` for targets that failed after validation. Push/EVT behave exactly as a normal send (EVT-010, `NotifyMessage` per copy). Audit `message.forwarded` (actor, source room, target rooms, count).
- **AC**
  - [ ] copy appears in each target with `forwarded_from` of the original author, also in the EVT-010 payload (TC-MSG-061)
  - [ ] re-forward keeps the first author (TC-MSG-062)
  - [ ] attachment copy has new storage keys; deleting the source message leaves the forwarded file readable (TC-MSG-063)
  - [ ] secret source → 422; secret target → 201 (TC-MSG-064)
  - [ ] non-member source → 403; foreign/non-member/deleted target → 404, nothing written anywhere (TC-MSG-065)
  - [ ] deleted/system source message or not-ready attachment → 422 (TC-MSG-066)
  - [ ] limits enforced (TC-MSG-067); replay creates no duplicates (TC-MSG-068)
  - [ ] edit of a forwarded message → 422 MSG_NOT_EDITABLE (TC-MSG-069)
  - [ ] no mentions / no AI bot job from a forwarded `@user`/`@ai` body (TC-MSG-070)
  - [ ] raw `metadata` is never serialized; only `forwarded_from` (TC-MSG-071)
- **Client**: "Forward" in the message action menu (not on system/deleted/optimistic messages, not in an active secret room) → searchable multi-select room picker (🔒 marks secret targets) → confirm → toast; bubbles render "Forwarded from {name}" above the content on web and mobile (TC-WEB-078..080).
- **Refs**: API-047, EVT-010, TC-MSG-061..071, TC-WEB-078..080

### 5.6 MEDIA — ไฟล์แนบ

#### FR-MEDIA-001 Upload flow (presigned) — P0 · PH2
- ตาม Section 3.3; `POST /uploads {kind, filename, mime_type, size_bytes, sha256?}` → ตรวจ limits ก่อนออก URL; `put_url` หมดอายุ 15 นาที; attachment `pending` หมดอายุ 1 ชม.
- `POST /uploads/{id}/complete` → HEAD object (size ต้องตรง ± 0), อ่าน 8KB แรก sniff mime (`finfo`), ไม่ตรง kind → ลบ object, `422 MEDIA_MIME_MISMATCH`; ผ่าน → `status=uploaded` → job → `ready`
- multipart สำหรับไฟล์ > 50MB (`POST /uploads` คืน `multipart: {upload_id, part_urls[]}` — P1, v1 ใช้ single PUT ได้ถึง 200MB)
- **AC**
  - [ ] เกิน size → `422 MEDIA_TOO_LARGE {max_bytes}` ก่อน upload
  - [ ] extension อยู่ใน blocked list → `422 MEDIA_TYPE_BLOCKED`
  - [ ] complete ซ้ำ → 200 idempotent
  - [ ] upload ค้าง 1 ชม. → purge
- **Paste into the web composer (DEC-099)**: Ctrl/Cmd+V with image files on the clipboard stages them exactly like picked files (same ticket → PUT → complete → send pipeline, same chip, limits and blocked-type rules). Real `text/plain` on the clipboard wins (spreadsheet / Word / web selections also carry a rendered PNG) — then the browser pastes the text and nothing is attached.
  - [ ] a screenshot, a file copied from a folder, and browser "Copy image" attach; a spreadsheet selection and plain text paste as text, uploading nothing (TC-CORE-PASTE-001..012, TC-WEB-PASTE-001..006)
  - [ ] the generic clipboard name `image.png` becomes `pasted-HHMMSS[-n].ext`, short enough to show whole in a phone chip, so two screenshots are distinguishable; a real file name is kept (TC-CORE-PASTE-013..020, TC-WEB-PASTE-007..008, TC-WEB-PASTE-013)
  - [ ] only a paste inside the composer is handled — another field, or nothing focused, is inert; non-image files are left to the picker (TC-WEB-PASTE-009..011); a phone-width chip row does not overflow (TC-WEB-PASTE-012)
- **Refs**: API-060..061, EVT-030, TC-MEDIA-001..012, DEC-099, TC-CORE-PASTE-001..020, TC-WEB-PASTE-001..013

#### FR-MEDIA-002 ประมวลผลภาพ — P0 · PH2
- worker: strip EXIF (ยกเว้น orientation → apply แล้ว strip), gen `thumb_sm` (400px longest side, webp q80), `thumb_md` (1280px, webp q85), อ่าน width/height; HEIC → แปลง original เป็น JPEG เพื่อให้ web เปิดได้ (เก็บ HEIC ต้นฉบับด้วย)
- GIF: ไม่ resize (เก็บ animation), thumb เป็น frame แรก
- **Refs**: TC-MEDIA-013..018 (unit: `ImageProcessor`)

#### FR-MEDIA-003 ประมวลผลวิดีโอ — P0 · PH2
- worker: ffprobe → duration/width/height; poster frame ที่ 1 วินาที (webp 1280px); ถ้า codec ไม่ใช่ H.264/AAC ใน mp4 → flag `metadata.playable_web=false` และ client บอกให้ดาวน์โหลด (ไม่ transcode — NG7); mobile client บีบอัด (1080p, H.264) ก่อนอัปโหลดถ้าไฟล์ > 50MB
- **Refs**: TC-MEDIA-019..023

#### FR-MEDIA-004 ดาวน์โหลด/แสดงผล — P0 · PH2
- ทุก URL ที่ส่งให้ client เป็น presigned GET หมดอายุ 1 ชม. (ผ่าน nginx path `/storage/...` ที่ proxy ไป MinIO); `Content-Disposition: attachment; filename*=UTF-8''...` สำหรับ kind=file; inline สำหรับ image/video; header `Content-Type` จาก DB (sniffed) ไม่ใช่จาก object
- **disposition/Content-Type ตัดสินด้วย allowlist ที่ `InlineSafety` (DEC-072)**: inline เฉพาะ raster image / video / audio ที่ระบุไว้ นอกนั้น `attachment` + `application/octet-stream` เสมอ — บังคับทั้งบน presigned GET (เซ็นอยู่ใน query string จึงถอดไม่ได้) และบน local disk route; SVG/XML ยัง **อัปโหลดได้ตามสเปกในฝั่ง internal** และปลอดภัยด้วยชั้นนี้ ส่วนฝั่ง public chat ถูกปฏิเสธตั้งแต่ตอนอัปโหลด (FR-PCHAT-020)
- **AC**
  - [ ] URL หมดอายุ → client refetch message เพื่อรับ URL ใหม่ (api-client มี interceptor)
  - [ ] video เล่นแบบ range request ได้ (206)
  - [ ] SVG ห้ามแสดง inline (treat เป็น file) — กัน XSS
- **Refs**: TC-MEDIA-024..028

#### FR-MEDIA-005 ลบไฟล์ — P0 · PH2
- ตาม FR-MSG-006 / FR-ROOM-008 / retention; job ลบ original + derived; ถ้า MinIO ลบไม่สำเร็จ retry 5 ครั้ง backoff แล้ว log `media.delete_failed` เพื่อ admin ตามลบ
- **Refs**: TC-MEDIA-029..032

#### FR-MEDIA-006 Virus scan — P1 · PH3
- ClamAV container; scan ไฟล์ kind=file หลัง upload; พบ → `status=failed`, ลบ object, audit `media.malware_detected`, แจ้ง uploader
- **Refs**: TC-MEDIA-033..035

### 5.7 READ — Read receipts & Unread

#### FR-READ-001 Mark as read — P0 · PH1
- `POST /rooms/{id}/read {seq}` → `last_read_seq = max(current, seq)`; broadcast `EVT room.read` (ผู้อ่าน, seq) ไปห้อง; อัปเดต unread ของ user ทุก device ผ่าน `private-user` (`EVT workspace.unread_changed`)
- client ยิงเมื่อ: เปิดห้องและ viewport ถึงข้อความล่าสุด, มีข้อความใหม่เข้ามาขณะ focus; throttle 1 วิ
- **AC**
  - [ ] seq ถอยหลัง → ไม่เปลี่ยน, 200
  - [ ] seq > room.last_seq → clamp
- **Refs**: API-045, EVT-013, TC-READ-001..006

#### FR-READ-002 แสดงสถานะอ่าน — P0 · PH1 (dm) / P1 · PH2 (group)
- DM: ใต้ข้อความล่าสุดที่ตนส่ง แสดง "อ่านแล้ว" ถ้า `other.last_read_seq >= seq`
- Group: แสดง "อ่านแล้ว N" ; กดดูรายชื่อ (`GET /rooms/{id}/read-status?seq=`)
- **Refs**: API-046, TC-READ-007..010

#### FR-READ-003 Unread badge — P0 · PH1
- ระดับห้อง (ตัวเลข), ระดับ workspace (จำนวนห้องที่ unread>0), ระดับ app (icon badge = รวมทุก ws); ห้อง muted ไม่นับใน workspace/app badge แต่แสดงตัวเลขจาง ๆ ที่ห้อง
- **Refs**: TC-READ-011..014, TC-CORE-009..012

### 5.8 RT — Realtime

#### FR-RT-001 WebSocket connection & auth — P0 · PH1
- Reverb ที่ `/ws`; auth ผ่าน `POST /broadcasting/auth` ด้วย bearer; channels:
  - `private-user.{user_id}` — เหตุการณ์ส่วนตัวข้าม workspace
  - `private-workspace.{ws_id}` — เหตุการณ์ระดับ ws (user.updated, member changes)
  - `private-room.{room_id}` — ข้อความ/typing/read
  - `presence-workspace.{ws_id}` — online list
- client subscribe: user + current ws + presence ws + **ทุกห้องที่อยู่ใน list ที่โหลดแล้ว** (≤ 200 ห้อง; ถ้ามากกว่า subscribe เฉพาะ 200 ล่าสุดและพึ่ง `private-user` `room.activity` สำหรับที่เหลือ — DEC-009)
- **AC**
  - [ ] subscribe ห้องที่ไม่ใช่ member → 403 จาก auth endpoint
  - [ ] access token หมดอายุ → client refresh แล้ว reconnect; ไม่ spam reconnect (exponential backoff 1s→30s)
  - [ ] ถูกถอดจากห้อง/ws → server ส่ง event แล้ว client unsubscribe
- **Refs**: TC-RT-001..006

#### FR-RT-002 Reconnect & catch-up — P0 · PH1
- เมื่อ connection state กลับเป็น `connected` หลังหลุด > 2 วิ → รัน sync ตาม FR-MSG-009; แสดง banner "กำลังเชื่อมต่อใหม่…" ถ้าหลุด > 5 วิ
- **Refs**: TC-CORE-013..016, TC-WEB-020..022

#### FR-RT-003 Typing indicator — P1 · PH2
- client whisper `typing` บน `private-room` (ไม่ผ่าน server) ทุก 3 วิขณะพิมพ์; ผู้รับแสดง "X กำลังพิมพ์…" หมดอายุ 5 วิ; รวมชื่อ ≤ 3 คน + "และอีก N"
- **Refs**: TC-CORE-017..019

#### FR-RT-004 Presence (online/offline/last seen) — P1 · PH2
- presence channel → online set; heartbeat ทุก 30 วิ ลง Redis `presence:{ws}:{user}` TTL 60 วิ; ออฟไลน์ = ไม่มี key; `last_seen_at` แสดง "ออนไลน์ล่าสุด 5 นาทีที่แล้ว" (ปัดตามช่วง: เมื่อสักครู่/N นาที/N ชั่วโมง/วันที่)
- user ตั้งค่า "ซ่อนสถานะออนไลน์" ได้ (P2)
- **Refs**: TC-RT-007..010

### 5.9 NOTI — Notifications

#### FR-NOTI-001 ลงทะเบียน push token — P0 · PH2 (web) / PH3 (mobile)
- `PUT /me/devices/{device_id} {push_token, push_provider, platform, app_version, locale}`; token เดิมของ user อื่นบน device เดียวกัน → ย้าย owner; logout → ลบ token
- **DEC-103**: `device_id` เป็นของ user คนเดียว — `device_id` ที่เป็นของคนอื่น → `403 DEVICE_FORBIDDEN` โดยไม่แก้อะไรเลย (ไม่ลบ token ของเจ้าของ); push token อยู่บน device row เดียวเสมอ (ย้ายจาก row อื่นของใครก็ได้ รวมถึง row เก่าของ user เดิม). Web เก็บ `device_id` แยก**ต่อ user** ต่อ browser (`banana-chat:web-device-id:<user_id>`) — ไม่แยกตาม workspace (push token เป็นของ account) และไม่ต้องแยกตาม domain (localStorage แยกตาม origin อยู่แล้ว); ถ้าได้ `DEVICE_FORBIDDEN` client สุ่ม id ใหม่แล้วลองซ้ำ 1 ครั้ง
- **Refs**: API-070, TC-NOTI-001..004, TC-NOTI-064..065, TC-CORE-076..080

#### FR-NOTI-002 กติกาการส่ง push — P0 · PH2
- ส่งเมื่อมี `message.created` (type ≠ system) ให้ทุก member ยกเว้น: sender; ห้อง `mode=none` หรือ `muted_until > now`; ห้อง `mode=mentions` และไม่ถูก mention; user อยู่ใน DND; user มี device ใดที่ `focused_room_id == room` ภายใน `push.suppress_if_focused_seconds` (client รายงาน focus ผ่าน whisper `focus` บน `private-user` หรือ `POST /me/focus` ทุก 20 วิ)
- payload: `title` = ชื่อห้อง (group) หรือชื่อผู้ส่ง (dm), `body` = "ผู้ส่ง: ข้อความ" (group) / ข้อความ (dm) ตัดที่ 120 ตัว; `preview_in_push=false` → body="ข้อความใหม่"; data: `{room_id, workspace_id, message_id, seq}`; `collapse_key=room_id`; `badge` = app unread
- **AC**
  - [ ] มี unit test ครอบทุก branch ของ `PushDecisionService`
  - [ ] ส่งล้มเหลวเพราะ token invalid (FCM `UNREGISTERED`) → ลบ token; error อื่น → `push_failed_count++`
  - [ ] job ทน retry (idempotent ด้วย `message_id+device_id` ใน Redis set TTL 1 วัน)
- **Refs**: TC-NOTI-005..018

#### FR-NOTI-003 Web push — P0 · PH2
- Service worker + FCM web; ขอ permission หลัง user login แล้วกดปุ่ม (ไม่เด้งทันที); คลิก notification → focus tab + เปิดห้อง; ถ้า tab กำลัง focus ที่ห้องนั้น → ไม่แสดง (in-app highlight แทน)
- **Refs**: TC-WEB-030..033

#### FR-NOTI-004 Mobile push — P0 · PH3
- expo-notifications; foreground: แสดง in-app banner เฉพาะห้องอื่น; background/killed: system notification; tap → deep link `orgchat://ws/{ws_id}/room/{room_id}`; grouped ตามห้อง (Android channel `messages`, iOS thread-id=room_id); badge count sync กับ server ทุกครั้งที่ app foreground
- **Refs**: TC-MOB-030..036

#### FR-NOTI-005 ตั้งค่าแจ้งเตือน — P0 · PH2
- ต่อห้อง: `PUT /rooms/{id}/notifications {mode, muted_until}` (ตัวเลือก: 1 ชม., 8 ชม., 1 วัน, ตลอด)
- ทั่วไป: `PUT /me/notification-settings {dnd_start, dnd_end, dnd_days, sound, preview_in_push}`
- **Refs**: API-071..072, TC-NOTI-019..024

#### FR-NOTI-006 In-app notification center — P1 · PH4
- `GET /me/notifications` รายการ mention, added to room, session revoked; mark read; ไม่ใช่ที่เก็บข้อความ
- **Refs**: API-073

#### FR-NOTI-007 Browser attention — P0
- Play a short sound on eligible new messages, room invitations and session revocations while the app is running, after a trusted browser gesture unlocks audio. Respect sound=false, mute/mention-only and DND; suppress message sound in the focused visible room, deduplicate event IDs and limit bursts to one sound/second. Never replay blocked alerts. Sound toggle in notification center persists via API-072.
- EVT-063 `notification.alert` on private-user.{uid}: envelope data `{id, room_id, kind}` (message/added_to_room/session_revoked), no message content; dispatch after commit. Browser title `(N) {ActiveWorkspaceName}` sums API-008 total_unread **across all workspaces** (unchanged by DEC-082 — the count is still the cross-workspace total, only the trailing label changed) while a workspace is active, e.g. `(7) TryCatch`; falls back to `(N) Banana Chat` with no active workspace, and to bare `Banana Chat` at zero/logout.
- FR-WEB-UI: initial `/` route exposes conversations on mobile; entering a room closes the drawer. Failed room fetch shows Retry and performs bounded automatic retries.
- App icon badge (DEC-113): an installed web app (Safari "Add to Dock", Chrome/Edge install) shows the same cross-workspace total via the Badging API. Cleared at zero, on logout and while privacy mode is on. No-op where unsupported; rejection is ignored (Safari needs notification permission). Updates only while the app is running — badge from a closed-app push is out of scope.
- Tests: TC-NOTI-025..028, TC-NOTI-066..067, TC-READ-013, TC-WEB-043.

#### FR-NOTI-008 Privacy mode — masked notifications — P0
- A per-user `privacy_mode` (stored in `user_notification_settings`, API-072/`GET /me`) that, while ON, makes EVERY server-built notification for that RECIPIENT content-free on OS-visible / lock-screen / cross-app surfaces (FCM push incl. android/apns/webpush sub-blocks and the data copies; see DEC-087 for in-app scope): title = "Banana Chat", body = one generic line by kind in the recipient's `users.locale` (th default) — message `ข้อความใหม่`/`New message`, photo `รูปภาพใหม่`/`New photo`, video `วิดีโอใหม่`/`New video`, file `ไฟล์ใหม่`/`New file`, call `สายเรียกเข้า`/`Incoming call`, mention `มีการกล่าวถึงคุณ`/`You were mentioned`. No room name, sender name, avatar or message text anywhere in the serialized push (kind mapping: text→message, image→photo, video→video, other attachment→file, mention→mention).
- The decision is read off the RECIPIENT's setting, never the sender's (DEC-076 discipline); `data` room_id/message_id/seq and collapse_key (opaque ULIDs) stay for deep-link routing and grouping. Delivery is NOT suppressed — privacy changes what a notification says, not whether it fires (the ringing alert EVT-063 was already content-free and stays so). `preview_in_push=false` keeps its own narrower behaviour (generic body, title unchanged) when privacy_mode is off; privacy_mode is a superset. Applies to notifications generated after the flag is on — already-stored OS notification history is not rewritten.
- Masked server paths: `PushDecisionService::payload` (NotifyMessage), `NotifyPublicChatMessage` (title=customer_name masked), mention/added_to_room/ticket_due in-app feed rows (snippet/room_name/title withheld), wording centralized in `PrivacyMasker` (client renders the same strings).
- Tests: TC-NOTI-040..053, TC-WEB-PRIVACY-022.

#### FR-NOTI-009 Privacy mode — app lock — P0 (web client; mobile follow-up)
- While `privacy_mode` is ON the client re-locks on every app open (cold start, PWA launch) and return (tab/app hidden→visible, bfcache pageshow) and requires the account password before anything is readable. The password is re-checked against the NEW endpoint API-236 `POST /me/verify-password` (hash check ONLY — no token issue/refresh/rotation/revocation, never through LoginAction which bulk-revokes other sessions; dedicated limiter `verify-password` 8/min per user id + IP; never logs the password).
- Client caches a flag-only copy in localStorage `bc.privacy_mode` so a cold start can lock BEFORE `/me` returns. Honest limits (DEC-087): a shoulder-surfing/curiosity guard, not encryption; native Expo app gets masked pushes for free but has no app lock yet.
- Explicit attachment-picker exception (DEC-087): a single-use exemption is granted only by a trusted (`isTrusted` plus active user activation) click on an app-owned file input, capped at 60 seconds, consumed by change/cancel/expiry or the first return; synthetic events never grant it (TC-AUTH-PRIVACY-004, TC-WEB-PRIVACY-019/020). Cost: an unlocked user who opens the picker and switches apps can return within that window without re-entering the password. Mobile native pickers hide the page; interrupting the user’s own upload with a lock is worse than this bounded single-use window. The app-switcher cover still applies.
- Cross-device `user.updated` triggers an authoritative `/me` refresh. Enabling on an already-visible, unlocked client masks desktop popups/tab title immediately without interrupting typing; the next hide→visible requires the password. Accepted enable transitions invalidate older settings reads.
- Tests: TC-AUTH-039..043 (server half), TC-AUTH-PRIVACY-001..011, TC-WEB-PRIVACY-001, TC-WEB-PRIVACY-010..023.

#### FR-NOTI-010 Incoming-call ring push — closed-app ringing for 1-to-1 calls — P0 (web/PWA + FCM devices; native ring UI out of scope)
- When a **DM** call starts, every FCM-registered device of the callee (`devices.push_token` set, not `push_disabled_at`) gets an `Incoming call` push; the push repeats every 10 s for the 60 s ring window (6 ticks, `NotifyIncomingCall`). The web push is a `webpush.notification` with the same `tag` (`call-{id}`) + `renotify=true` so each tick re-alerts instead of stacking, `requireInteraction=true`, a ring-like `vibrate` pattern, headers `Topic=call-{id}`, `TTL=60`, `Urgency=high`. Android: `priority=high`, `ttl=60s`; APNs: `apns-expiration=now+60`. Call pushes carry no `badge` (a ring must not reset the unread count).
- Gate = the EXISTING `CallService::start` eligibility for EVT-063 (allowed member, `sound` on, not in DND, room mode ≠ none, not muted). A callee who is not eligible gets neither the in-app alert nor the push. Group calls do not ring-push.
- The loop stops (no send, no re-queue) when the call has ended, connected, was joined by the callee, is past 60 s, the callee lost access, or the callee has no deliverable device. Per-device idempotency key `push:call:{call}:{phase}:{tick}:{device}` makes a queue retry harmless; one failing device never blocks the others.
- Tap opens `/rooms/{room_id}`, where the existing in-app Accept/Decline banner (FR-CALL-001, `canRingCall`) is shown. A visible app tab still gets only the in-app ringtone — the Firebase SDK hands the message to the page instead of rendering it.
- Missed call: when a DM call ends before it connects (caller cancels, 60 s reconcile, caller leaves) and the callee neither declined nor joined, and a ring push actually went out (`call:ring-pushed` marker), a quiet `call_missed` push with the SAME tag/topic replaces the ringing notification (`Missed call`, `requireInteraction=false`, `renotify=false`, TTL 3600). Sent 3 s after the end so an in-flight ring tick cannot land after it. A callee decline sends none.
- Privacy mode (FR-NOTI-008) is read off the RECIPIENT: title `Banana Chat`, body from `PrivacyMasker` kinds `call` / `missed_call` (th `สายเรียกเข้า` / `สายที่ไม่ได้รับ`, en `Incoming call` / `Missed call`); the caller name and avatar never leave. An avatar is never sent on call pushes.
- Honest limits (DEC-095): a web push cannot loop a ringtone — it is a repeated alert (one chime + vibration per tick, subject to OS notification settings); iOS Safari delivers web push only to an installed PWA, one default chime per push; no Answer/Decline buttons on the notification (tap-through only); no native Expo/CallKit ringing; group calls not covered.
- Tests: TC-NOTI-054..063.

### 5.9a KAN — shared workspace Kanban (TASK-BE/WEB/ADM/QA-041)

| ID | Requirement / acceptance criteria | Tests |
|---|---|---|
| FR-KAN-001 | Exactly one board per workspace, initialized with To do / In progress / Done. All active members read/create/edit/move/comment; IDs, lanes, assignees, queries and realtime are workspace scoped; foreign resource IDs return 404 and invalid lane/assignee 422. | TC-KAN-001,005 |
| FR-KAN-002 | Workspace owner/admin configures lanes in board settings; system admin configures each workspace via /admin/kanban. Add/rename/color/reorder/completed flag, max 30 lanes, retain at least one lane. Reject deleting occupied lanes; no implicit ticket deletion. Audit lane writes. | TC-KAN-002,007 |
| FR-KAN-003 | Tickets have per-workspace sequential number, title (200), Markdown description (20k), type task/bug/story, priority low/medium/high/urgent, optional active-member assignee, reporter, labels (10×30), deadline datetime, version, timestamps. Drag across lanes or accessible status select. Version conflict returns 409; no silent overwrite. Comments (10k) cursor-paginated 50/page, immutable history retained (latest 100 displayed). Search title/number, filter mine/priority, 100 tickets/page with Load more. | TC-KAN-003,006,008 |
| FR-KAN-004 | Every minute scheduler persists ticket_due notification to the current active assignee when due_at <= now and lane not completed, workspace active. One reminder per assignment/deadline cycle, reset on deadline/assignee change or reopening. Skip unassigned/inactive/removed users and completed tickets; catch up overdue after downtime. Durable feed available offline; realtime sound respects sound/DND. Clicking opens the ticket. Ticket notifications only shown in their active workspace. No email/closed-browser push guarantee. | TC-KAN-004,005,009 |
| FR-KAN-005 | EVT-064 board.changed contains no ticket content, private-workspace channel. Web refreshes lanes/tickets/details; 30s polling and refocus recover missed events. Switch workspace clears local drafts and shows only that board. | TC-KAN-001,008 |
| FR-KAN-006 | Tickets support up to 20 ordered image attachments through existing upload APIs (JPEG/PNG/GIF/WebP; existing upload size limits). Create/edit accepts attachment_ids; omitted preserves images, [] removes all. New images must be owned by the actor, in this workspace, completed and unused by any message/note/ticket. All active workspace members may preserve/remove existing images; removals are soft-deleted and purged after 24h. Version checks make body/images atomic. Web supports multi-select upload, status/errors, removal, gallery/viewer, Markdown toolbar, keyboard bold/italic and safe Preview. | TC-KAN-010..015 |
| FR-KAN-007 | **Share a ticket to chat, copy a ticket link, open it by deep link (DEC-100).** (a) The ticket drawer shows the link `{origin}/board/{ticketId}?ws={workspaceSlug}` with **Copy link** (clipboard, "Copied" status, read-only field fallback) and **Share to chat**: pick ONE room (rooms the user belongs to, secret rooms allowed, search), optional note (≤ 500), Send = a plain `POST /rooms/{id}/messages` whose body is `[note\n]<ticket URL>` — **no new message kind**, no `metadata`, nothing server-side beyond API-240. `client_message_id` is generated once per dialog open and reused on retry (no duplicate). Share/Copy are disabled in an archived workspace. A share is a normal message by the sharer (not a forward). (b) Deep link `/board/:ticketId?ws=slug`: `ws` is one of the viewer's workspaces and differs from the current one → switch workspace once (drafts cleared, FR-KAN-005) and open the drawer; `ws` not among the viewer's workspaces → "no access" notice with **no** ticket request; ticket 404/403 → "Ticket not found". (c) A logged-out visitor of the link is sent to `/login?returnTo=…` and returns to the same URL afterwards; `returnTo` is a whitelist (`ticketReturnPath` / `meetingReturnPath`), never an arbitrary path. (d) The link carries no secret and grants nothing beyond login + workspace membership. (e) Ticket cards in chat: see FR-MSG-013. New strings go through i18n (`board.*`, `chat.ticket*`); the rest of the board stays English (known gap). | TC-KAN-016..020, TC-WEB-TSHARE-001..008, TC-CORE-073..074 |

Data: kanban_boards(workspace_id PK,next_number); kanban_lanes(workspace_id FK,name,color,position,is_done); kanban_tickets(workspace_id FK,number unique per workspace,lane_id composite workspace FK,fields above,due_notified_at); kanban_comments(ticket_id FK,author,body); kanban_history(ticket_id FK,actor,changes). All records cascade with workspace/ticket removal; lanes with tickets cannot be deleted. Existing API-073 gains ticket_due event type; chat unread title remains message-only.

API-140 GET /board; API-141 POST /board/lanes; API-142 PATCH /board/lanes/{id}; API-143 DELETE /board/lanes/{id}; API-144 GET /board/tickets?q&assignee&priority&cursor; API-145 POST /board/tickets; API-146 GET /board/tickets/{id}?before; API-147 PATCH /board/tickets/{id} (version required); API-148 POST /board/tickets/{id}/comments. All require auth + active workspace membership and X-Workspace-Id. Lane mutations additionally require workspace owner/admin. Shared client wrappers in api-client and pure ticket/deadline helpers in chat-core.

### 5.9b CALL — room calls (TASK-BE/WEB/CORE/INF/QA-042)

| ID | Acceptance criteria | Tests |
|---|---|---|
| FR-CALL-001 | Active room members start/join one shared video call in a dm/group; voice-only calls in dm. Maximum 8 participants (default only — admin-adjustable per FR-CALL-006/DEC-057; dm stays 2). Concurrent starts return the existing call. | TC-CALL-001,002 |
| FR-CALL-002 | Incoming call banner with caller/room, accept/decline; unanswered dm expires after 60 seconds. Leaving dm ends it; group continues until last participant leaves. Starter may end for everyone. | TC-CALL-003,004 |
| FR-CALL-003 | Camera/microphone controls, participant names/grid, screen sharing for video, browser audio playback recovery, explicit device errors. Calls survive navigation; logout/leave releases devices. | TC-CALL-008,009 |
| FR-CALL-004 | Server-issued room-specific grants; voice grants microphone-only. Current user, login session, workspace and room membership required at signaling admission. Reconcile every 10 seconds to evict revoked members/sessions; end on deleted/archived room/workspace. Private room calls allow no guests; public meetings use FR-MEET below. No recording or AI participation. | TC-CALL-005,006,007 |
| FR-CALL-005 | Self-hosted LiveKit SFU; trusted HTTPS signaling and TURN/TLS relay. Feature remains disabled until configured. Test actual two-way media and three-way video; synthetic QA is not physical-device or network capacity certification. | TC-CALL-010,011 |
| FR-CALL-006 | System admins adjust group-call/public-meeting capacity at Admin → Settings (`call.max_participants`, 2–50, default 8, DEC-057). The value is a creation-time snapshot stored on each room call and meeting link: admission (under the existing admission locks) and SFU `CreateRoom` `max_participants` share the same stored snapshot. Direct rooms stay capped at 2. Admin changes apply to new calls and meeting links only — active ones keep their snapshot (no disconnects; LiveKit `CreateRoom` never updates an existing room's `max_participants`). Capacity is an admission bound, not a promise that the SFU/network sustains it. Supersedes the fixed 8 in FR-CALL-001/FR-MEET-001. | TC-CALL-020..024 |

API-150 GET /calls (active calls in member rooms); API-151 POST /rooms/{id}/calls {kind:voice|video}; API-152 POST /calls/{id}/join returns short-lived media token + url; API-153 POST /calls/{id}/leave; API-154 POST /calls/{id}/end (starter only); API-155 POST /calls/{id}/decline; API-156 GET /calls/authorize-media (JWT-only signaling authorization, 204/401/403). EVT-070 call.changed private user channels (metadata only, never media tokens). All ordinary calls use existing auth/workspace middleware. Store room_calls and call_participants; session-bound opaque participant IDs. No browser-closed push ringing in this release.

#### Meeting presentation and playback — TASK-WEB/CORE/QA-045

| ID | Acceptance criteria | Tests |
|---|---|---|
| FR-CALL-007 | All private calls and public meetings join with camera off; only the participant enables it. Concurrent screen sharing by multiple participants is allowed. First available screen fills the main stage automatically; viewer can select any participant/guest or screen, request browser fullscreen, and return to automatic focus. A removed selection falls back to another share or grid. Browser fullscreen requires a user gesture; automatic focus expands inside the meeting. | TC-CALL-030,032 |
| FR-CALL-008 | Playback uses 150% default gain with a 0–300% session volume control and compressor for loud peaks. Browser microphone processing explicitly requests echo cancellation, noise suppression and automatic gain. Audio-unlock and standard playback fallback remain available; disconnect releases the AudioContext. The boost AudioContext is created on every browser, phones included; while it is not running (a backgrounded phone, locked autoplay) playback falls to the muted `<audio>` elements at no more than 100% and returns to the boost graph once the context runs again (DEC-094). Synthetic transport/signal tests do not certify physical speaker loudness. | TC-CALL-031, TC-CALL-049..050 |
| FR-CALL-009 | Calls and public meetings stay usable on mobile browsers when the user switches apps and returns (DEC-086). Participant join tokens are issued with `calls.token_ttl` (default 6 h; API-to-SFU tokens stay 60 s) so a backgrounded client's reconnect is not 401'd; revocation is unchanged — signaling re-checks participant membership on every connect, and a participant with `left_at` set is denied even with an unexpired token. A disconnect only ends the call for terminal reasons (client-initiated, room deleted, participant removed, duplicate identity, join failure after SDK retries, or the call already ended server-side); every other reason triggers an automatic rejoin with fresh credentials and backoff (1 s, 2 s, 4 s, 8 s, max 6 attempts (only failures while the tab is visible and online count), retried immediately on tab visible/page show/network online), showing a non-blocking "Reconnecting…" status; rejoin gives up only when attempts are exhausted or the call/meeting ended. Meeting rejoins resume the same participant (no duplicate row) and keep the participant token usable for leave. On every browser the boost AudioContext is created; when a backgrounded iOS/Android page suspends it, playback falls back to plain `<audio>` elements (100%) and returns to the boost graph when the context runs again (DEC-094, which supersedes DEC-086(c)); an interrupted AudioContext is resumed when the page is visible. The tab registers as active media (Media Session with hangup/toggle-microphone actions, screen wake lock while visible, OS-muted microphone restored on return unless the user muted it), and `navigator.audioSession` requests play-and-record where supported. Physical-device/background OS behaviour is not certifiable by synthetic tests. | TC-CALL-040..042, TC-MEET-011 |
| FR-CALL-010 | Starting a NEW call in a room (DM voice/video, group video; not a repeat start that returns the existing call) posts system message `call_started` `{call_id, kind}` from the caller, delivered live to the room and the members' room lists (preview `📹 เริ่มวิดีโอคอล` / `📞 เริ่มโทรด้วยเสียง`), no push. The web timeline shows it as a card: caller + kind, time, and while that call is active a Join button (joins that exact call) with the live participant count; "You're in this call" in the joined tab; "Call ended" once it is gone; no button when calls are disabled. Public meetings have no room and post nothing (DEC-091). | TC-CALL-046..048, TC-WEB-CALLMSG-001..007 |

### 5.9c MEET — public meeting links (TASK-BE/WEB/CORE/QA-043)

| ID | Acceptance criteria | Tests |
|---|---|---|
| FR-MEET-001 | Active workspace members create named public video meetings and copy an unguessable link. Creator lists/manages only own links within the workspace; expiry is either explicit (1–168 hours, default 168) or "never expires" (null) for standing rooms, and the owner can later change a meeting's expiry (convert to permanent or shorten) without creating a new link. Capacity is snapshotted from `call.max_participants` at link creation (FR-CALL-006, default 8). No room/message access is granted by a meeting link. A permanent link expires only when the creator ends it or creator/workspace state changes. | TC-MEET-001,002,013,015,016 |
| FR-MEET-002 | Public lobby works without login. Active signed-in accounts use their server-owned display name, never a supplied name; anonymous visitors must enter a trimmed 1–80 character name. Guests are labeled Guest in media. Invalid supplied credentials do not silently become anonymous. | TC-MEET-003,004 |
| FR-MEET-003 | Participants join audio/video and screen share using room-scoped media credentials. A private browser participant token permits rejoin/leave only for that participant; member participation also binds the login session. Capacity checks serialize; absent reservations expire after 30 seconds. | TC-MEET-005,006,011 |
| FR-MEET-004 | Creator can end/revoke a link. Expired/ended meetings, archived workspaces and revoked creator membership deny new joins and evict active participants within 10 seconds. A meeting with no expiry (null) never times out — a permanent link expires only when the creator ends it or creator/workspace state changes. Member logout/suspension revokes that participant. Empty media rooms can sleep and are recreated on the next valid join; a link never grants chat membership. | TC-MEET-007,008,009,014 |
| FR-MEET-005 | Public meeting UI includes lobby identity, guest name validation, copy link, errors/full/expired/never-expires states, media controls, leave and creator-only end. Reuse call media renderer; cleanup on navigation/logout releases tracks. Existing private-call regression and forced TURN TLS member/guest media pass. | TC-MEET-010, TC-MEET-WEB-001..006 |

API-160 GET/POST /meetings (authenticated workspace creator list/create); API-161 POST /meetings/{id}/end (creator, workspace); API-165 PUT /meetings/{id}/expiry (creator changes expiry — null = never expires, FR-MEET-001/DEC-112); API-162 GET /public-meetings/{code} (optional valid account identity); API-163 POST /public-meetings/{code}/join (optional account, name and optional participant_token); API-164 POST /public-meetings/{code}/leave (participant_token). API-156 also validates meeting-scoped media grants against meeting_participants. Public endpoints are rate-limited; guest credentials never authorize app APIs. No email collection, waiting room, recording or public directory in this release.

### 5.10 SRCH — ค้นหา

#### FR-SRCH-001 ค้นหาข้อความ — P1 · PH4
- `GET /search/messages?q&room_id?&sender_id?&from&to&type&cursor` ภายใน ws; ผลลัพธ์ = ข้อความ + ห้อง + highlight; กดไปที่ข้อความ (`?around_seq=`)
- **ภาษาไทย**: Postgres FTS แบ่งคำไทยไม่ได้ → v1 ใช้ `pg_trgm` + `ILIKE` บน body (index GIN trgm) + FTS `simple` สำหรับอังกฤษ; P2 ย้ายไป Meilisearch (มี Thai segmenter) — DEC-010
- ค้นเฉพาะห้องที่ตนเป็น member และไม่ถูกลบ; ข้อความที่ถูกลบไม่ขึ้น
- **Refs**: API-080, TC-SRCH-001..008

#### FR-SRCH-002 ค้นหาไฟล์ — P1 · PH4
- `GET /search/files?q&kind&room_id` ค้นจาก `original_name`; แสดง grid รูป / list ไฟล์; ใน room info มีแท็บ "สื่อ/ไฟล์/ลิงก์"
- **Refs**: API-081, TC-SRCH-009..012

#### FR-SRCH-003 ค้นหาห้อง/คน (client-side + server) — P0 · PH1
- ช่องค้นหาบน sidebar: กรอง room list ใน memory ทันที + ค้น members ผ่าน FR-WS-005 เพื่อเริ่ม DM ใหม่

### 5.11 ADM — Admin Panel (System Admin)

#### FR-ADM-001 Admin auth — P0 · PH1
- Filament ที่ `/admin`; login ด้วย user ที่ `is_system_admin=true`; guard แยก `admin` (session cookie); บังคับ 2FA (TOTP) — P1; IP allowlist ตั้งได้ผ่าน env — P1
- **Refs**: TC-ADM-001..004

#### FR-ADM-002 สร้างผู้ใช้ — P0 · PH1
- ฟอร์ม: username, display_name, รหัสผ่านชั่วคราว (gen อัตโนมัติ + copy), workspaces + role, locale; **bulk import CSV** (`username,display_name,workspace_slug,role`) — P1
- สร้างแล้ว `must_change_password=true`; audit `user.created`
- **AC**: username ซ้ำ → error; รหัสชั่วคราวแสดงครั้งเดียว ไม่เก็บ plaintext
- **Refs**: TC-ADM-005..010

#### FR-ADM-003 แก้ไข/ระงับ/ปิดผู้ใช้ — P0 · PH1
- แก้ display_name, username (audit), is_system_admin; `suspend` (revoke ทุก session ทันที, กัน login) / `unsuspend`; `deactivate` (ถาวร: revoke sessions, ลบ push tokens, ถอดจากทุก ws เป็น status=removed, ใส่ system message `member_deactivated` ในทุกห้อง, ข้อความเก่ายังอยู่แสดงชื่อ + "(บัญชีถูกปิด)")
- **AC**: deactivate แล้ว reactivate ได้ (P1) แต่ต้อง assign ws ใหม่
- **Refs**: EVT-023, TC-ADM-011..018

#### FR-ADM-004 Reset password / ปลดล็อก — P0 · PH1
- ปุ่ม "Reset password" → gen ชั่วคราว, `must_change_password=true`, revoke ทุก session; ปุ่ม "Unlock" → `locked_until=NULL, failed_login_count=0`
- **Refs**: TC-ADM-019..022

#### FR-ADM-005 Workspace CRUD & assign member — P0 · PH1
- สร้าง ws (slug, name), archive/unarchive, ตั้ง retention; assign user เข้า ws พร้อม role; ถอดออก; เปลี่ยน role; ดู member count, storage used, message count
- assign แล้ว user ได้ `EVT workspace.member_added` ผ่าน `private-user` และ push
- **Refs**: EVT-020, TC-ADM-023..030

#### FR-ADM-006 ถอดผู้ใช้จาก workspace — P0 · PH1
- `workspace_members.status=removed`; ถอดจากทุกห้องใน ws (system message `member_removed` actor=system); ถ้าเป็น owner ของห้องใด → โอน owner ให้ admin ที่เก่าสุด หรือ member ที่เก่าสุด; ถ้าห้องเหลือ 0 คน → soft delete; DM ยังอยู่ให้อีกฝ่ายอ่าน (read-only)
- **Refs**: TC-ADM-031..036

#### FR-ADM-007 ดู/จัดการห้องและข้อความ (moderation) — P1 · PH2
- ค้นหาห้องใน ws, ดูสมาชิก, ลบห้อง, กู้คืนห้องที่ลบใน 30 วัน (FR-ADM-011), ดูข้อความ (read-only) พร้อม edit history, ลบข้อความ (`moderator`), export ห้องเป็น JSON/CSV — ทุก action audit
- **Refs**: TC-ADM-037..042

#### FR-ADM-008 Audit log viewer — P0 · PH1
- ตาราง filter ตาม actor/action/target/date/ws; export CSV; append-only (ไม่มี delete ใน UI)
- **Refs**: TC-ADM-043..046

#### FR-ADM-009 System settings — P0 · PH1
- แก้ค่าใน Section 4.4 ผ่าน UI (validation range); เปลี่ยนแล้วมีผลทันที (cache 60s); audit `settings.updated` เก็บ old/new
- **Refs**: TC-ADM-047..050

#### FR-ADM-010 Storage dashboard — P1 · PH2
- ใช้ไปเท่าไรต่อ ws, ต่อ kind, ไฟล์ใหญ่สุด 100 อันดับ, ปุ่ม re-run purge jobs, quota เตือนที่ 80%
- **Refs**: TC-ADM-051..053

#### FR-ADM-011 กู้คืนห้องที่ลบ — P1 · PH2
- ภายใน `purge_after`; `deleted_at=NULL`, broadcast `room.created` ให้ member เดิม; audit
- **Refs**: TC-ADM-054..056

#### FR-ADM-012 Sessions & devices ของผู้ใช้ — P1 · PH2
- ดูและ revoke session/device ของ user ใด ๆ; เห็น push token status

#### FR-ADM-013 Health & queue dashboard — P0 · PH1
- ลิงก์ Horizon, `/health` summary, failed jobs list + retry

#### FR-ADM-014 API feature directory — TASK-ADM-015
- Admin navigation covers API domains through moderation, settings, operations and an inventory derived from registered routes. User-owned send/typing/search/profile/notification preferences/AI consent-memory-generation actions remain in the member application under normal permissions; no admin impersonation or consent bypass.
- Room Notes may be inspected and removed by system admins (audited); shared pins may be removed; failed attachment processing may be retried. AI content review remains gated by `ai.admin_review_enabled` and audited.
- TC-ADM-070..079: populated resources and actions, settings coverage/types, moderation guard, mobile layout, device revoke, membership ownership transfer, and AI privacy.

#### FR-ADM-015 System logo (branding.logo_path) — DEC-082
- System admin uploads/removes the installation's logo from the "Branding" section of the existing System settings page (FR-ADM-009's Filament page) — a dedicated `FileUpload` field, not one of the generic per-key settings fields, since a file path isn't a bool/array/string/numeric scalar that page's generic type-inference loop renders. Stored as `branding.logo_path` in the existing `app_settings` table (§4.2), on local disk (never the `public`/S3 disk — this installation's `/storage/` route proxies MinIO, and a system-wide logo has no meaningful workspace scope for the per-workspace `Attachment` pipeline to attach to).
- PNG/JPEG/WebP, max 2MB. Replacing a logo deletes the previous file; removing clears the setting and deletes the file. Both actions are audited via the existing `settings.updated` audit action (old/new `branding.logo_path`).
- Shown wherever the built-in Banana mark previously was: the rail/mobile-top-bar/login-page brand mark, and the public `/join/:token` invitation page's header mark — object-fit: contain, no crop, own square white tile (yellow tile is reserved for the built-in fallback). Falls back to the built-in mark on missing config OR image-load failure, without changing surrounding layout. No favicon change (out of scope for this pass) and no admin-configurable app *name* — only the mark.
- **AC**: `GET /api/v1/app-config` (public, pre-auth) returns `{logo_url}` — `null` when unset, else a URL cache-busted by the setting's own `updated_at` (`Cache-Control: immutable`), so already-open clients don't need to poll but a genuinely new upload always gets a fresh URL. `GET /api/v1/branding/logo` (public) streams the file or 404s. Uploading a new logo — or removing one — over an already-consumed FileUpload value on the same page load must not resurrect a deleted path on a later, unrelated Save (the field is explicitly cleared after both actions).
- **Refs**: TC-ADM-071a, TC-ADM-080..086

#### FR-ADM-016 Public Chat integration guide (admin menu) — documentation only, no DEC
- New Filament page `/admin/public-chat-integration` ("Public Chat guide", System group, beside Public Chat API Keys) — a concise, curated summary of the FR-PCHAT partner integration: choose-your-tier guidance, the before-you-start checklist, the create→deliver→chat→poll→close flow, one full worked request/response (API-200), the six-line HMAC canonical string, and the six most-hit error codes.
- **Single source of truth, not a second copy**: the exhaustive, code-verified reference (`apps/api/resources/docs/public-chat/README.md`, ~1100 lines — quickstart, all three tiers, every error code, rate limits, security notes, troubleshooting) and `apps/api/openapi.yaml` are offered as direct authenticated downloads (`Action::make('downloadGuide'|'downloadOpenApi')`, same admin auth as the page, no new route) rather than re-typed on the page, so there is exactly one place each fact can drift. The guide's tree **moved** from repo-root `docs/integration/public-chat/` to `apps/api/resources/docs/public-chat/` — the prod build context is `apps/api` (`infra/docker-compose.prod.yml`'s `x-api-image` + `Dockerfile.prod`'s `COPY . .`), and the repo-root `docs/` tree is outside it; the guide has to ship inside the built image to be downloadable in prod.
- The example request/response uses `config('app.url')`'s host, not a hardcoded domain, so the page reads correctly on both staging and prod.
- Written for two readers at once: a human admin, and an AI coding agent implementing a partner integration — hence clear semantic headings, language-tagged code fences, and the direct guide/OpenAPI downloads as the machine-readable source.
- **AC**: page renders for a system admin; both downloads stream the real files; the common-errors table's codes match `ApiException`'s actual public-chat codes (a renamed/removed code fails the test, not just looks wrong on the page).
- **Refs**: TC-ADM-087..090

#### FR-ADM-017 Room Export integration guide (admin menu) — documentation only, no DEC
- Sibling of FR-ADM-016 for the FR-REXT machine tier: new Filament page `/admin/room-export-integration` ("Export guide", System group, beside "Public Chat guide") — the same curated-summary contract: who reads exports (summarizer/digest/archive cards), the before-you-start checklist (issue → plaintext shown exactly once → lost means revoke+reissue), the five-step first sweep, one full worked request/response (API-247), the cursor/polling rules table, and the six most-hit error codes (machine tier first, plus the member-tier `ROOM_FORBIDDEN` that surprises people).
- **Single source of truth, not a second copy**: the exhaustive code-verified reference is `apps/api/resources/docs/room-export/README.md` (quickstart, token lifecycle, fail-closed verification order, all four endpoints API-247..250, cursor semantics, the full message shape incl. tombstones/attachment metadata, error table, rate limits, the audit trail, security notes, troubleshooting) plus a runnable Bruno collection under `apps/api/resources/docs/room-export/bruno/` (no signer — plain bearer; `01 Export` machine tier + `02 Manage` member tier, contract assertions in each request's `tests` block). The guide tree lives under `resources/docs/` — not repo-root `docs/` — for the same prod-build-context reason as FR-ADM-016 (build context is `apps/api`; the guide must ship inside the image to be downloadable in prod). `openapi.yaml` is offered alongside as the second download.
- Example host from `config('app.url')`; the page cross-links its Public Chat sibling, and the Public Chat guide/page cross-link back, so neither integration looks orphaned.
- **AC**: page renders for a system admin; both downloads stream the real files; the common-errors table's codes match the shipped `REXT_*`/`ROOM_*`/`RATE_LIMITED` codes (a renamed code fails the test); TC-ADM-070's page-coverage dataset includes the new page.
- **Refs**: TC-ADM-091..094

### 5.12 OFF — Offline & Cache (Mobile เป็นหลัก, Web บางส่วน)

#### FR-OFF-001 Local cache — P0 · PH3
- Mobile: SQLite (expo-sqlite) เก็บ rooms, members, ล่าสุด 200 ข้อความ/ห้อง, attachments metadata; เปิดแอปแสดงจาก cache ก่อน (< 300 ms) แล้ว sync
- Web: IndexedDB (Dexie) เก็บ rooms + ล่าสุด 50 ข้อความ/ห้อง — P1
- cache แยกตาม `user_id + workspace_id`; logout → ลบ cache
- **Refs**: TC-MOB-001..008, TC-CORE-020..024

#### FR-OFF-002 Outbox (ส่งตอนออฟไลน์) — P0 · PH3
- ข้อความที่ส่งขณะ offline → บันทึกใน outbox (status `pending`) แสดงในห้องพร้อมไอคอนนาฬิกา; กลับมาออนไลน์ → ส่งตามลำดับ (ต่อห้อง FIFO) ใช้ `client_message_id` เดิม; ล้มเหลว 3 ครั้ง → status `failed` แสดงปุ่ม retry/ลบ
- attachment ใน outbox: เก็บ path ไฟล์ local, upload เมื่อออนไลน์
- **AC**: ปิดแอปแล้วเปิดใหม่ outbox ยังอยู่; ข้อความ pending ไม่มี seq → เรียงท้ายสุดตาม `created_local_at`
- **Refs**: TC-CORE-025..032, TC-MOB-009..014

#### FR-OFF-003 Background upload (mobile) — P1 · PH3
- ใช้ `expo-file-system` uploadAsync แบบ background session (iOS `NSURLSession`), progress ใน UI, ยกเลิกได้

### 5.13 I18N — ภาษา

#### FR-I18N-001 — P0 · PH1
- ไทย/อังกฤษ; key อยู่ใน `packages/shared/i18n/{th,en}.json` ใช้ร่วม web/mobile; server error message ส่งเป็น `code` + `message_en` client แปลจาก code; system messages แปลฝั่ง client; วันที่/เวลาแสดงตาม `users.timezone` และ locale (dayjs)
- **Refs**: TC-WEB-040..042

### 5.14 AI — AI Assistant (OpenAI-compatible)

**ภาพรวม**: ผู้ใช้ทุกคนคุยกับ "AI Assistant" ได้จากปุ่มที่ปักบนสุดของ sidebar ในทุก workspace; conversation เป็น **ของผู้ใช้** (ไม่ผูก workspace, เห็นชุดเดียวกันไม่ว่าจะสลับ ws ไหน — DEC-015) แต่ทุก request ยังส่ง `X-Workspace-Id` เพื่อคิด usage และตรวจว่า ws นั้นได้รับอนุญาตให้ใช้ AI; ข้อความถูกส่งไป **provider ภายนอกแบบ OpenAI-compatible** (`POST {base_url}/chat/completions`) ที่ System Admin ตั้งค่า; มี memory 2 ชั้น: (1) **conversation memory** = rolling summary ให้คุยยาวเกิน context window ได้ (FR-AI-005) และ (2) **user memory** = ข้อเท็จจริงถาวรเกี่ยวกับผู้ใช้ที่ AI สกัดเก็บและถูกใส่กลับทุกครั้ง (FR-AI-006)

**Flow หลัก (ส่งข้อความ → streaming)**
```mermaid
sequenceDiagram
  participant C as Client
  participant A as API
  participant Q as Queue (ai)
  participant R as Redis/Reverb
  participant P as AI Provider (OpenAI-compatible)
  C->>A: POST /ai/conversations/{id}/messages {client_message_id, content}
  A->>A: quota + concurrency check; insert user msg (seq n) + assistant msg (seq n+1, pending)
  A-->>C: 202 {user_message, assistant_message}
  A->>Q: GenerateAiReply(assistant_msg_id)
  Q->>Q: ContextBuilder: system prompt + user memories + summary + recent msgs ≤ budget
  Q->>P: POST /chat/completions stream=true
  loop each SSE delta
    P-->>Q: delta
    Q->>R: append buffer ai:gen:{id}; every 100ms/40 chars → broadcast ai.message.delta (private-user)
    R-->>C: ai.message.delta {index, delta}
    Q->>Q: check ai:cancel:{id}
  end
  Q->>A: save content/usage → status completed → broadcast ai.message.completed
  Q->>Q: dispatch ExtractMemories, CompactConversation?, GenerateTitle? , push if not focused
```

#### FR-AI-001 จุดเข้าใช้ & รายการ conversation — P0 · PH2
- **Behavior**: sidebar มีรายการ "AI Assistant" ปักบนสุด (ไม่ใช่ room, ไม่นับ unread รวม); คลิกเปิดหน้า AI ที่มี list conversation ของตน (เรียง `last_message_at desc`, แสดง title + วันที่) และปุ่ม "แชทใหม่"; `GET /ai/status` บอก `enabled`, `provider: {name, model}` (ไม่มี key), `limits`, `usage_today`, `memory_enabled`
- **AC**
  - [ ] AI ปิด (`ai.enabled=false`) หรือ ws ปัจจุบันไม่อยู่ใน `allowed_workspace_ids` → ปุ่มไม่แสดง; เรียก API → `403 AI_DISABLED` / `403 AI_WORKSPACE_NOT_ALLOWED`
  - [ ] ยังไม่มี provider ที่ `is_enabled && is_default` → ปุ่มแสดงแต่เปิดแล้วเห็น "ผู้ดูแลยังไม่ได้ตั้งค่า AI" (`503 AI_PROVIDER_NOT_CONFIGURED`)
  - [ ] list paginate 30, filter `archived`
- **Refs**: API-100..101, TC-AI-001..006

#### FR-AI-002 จัดการ conversation — P0 · PH2
- `POST /ai/conversations {title?}` → 201; `PATCH {title, archived}`; `DELETE` → soft delete + `purge_after=+30d` (ลบ ai_messages ตอน purge; memories ที่สกัดจากมันยังอยู่ — DEC-017); title ≤ 100 ตัว; conversation ของคนอื่น → 404 เสมอ
- **Refs**: API-102..105, EVT-055..056, TC-AI-007..013

#### FR-AI-003 ส่งข้อความและรับคำตอบแบบ streaming — P0 · PH2
- **Behavior**: `POST /ai/conversations/{id}/messages {client_message_id, content}` → ตรวจ `content` 1..`ai.max_message_chars`, quota (FR-AI-010), ไม่มี generation ค้างใน conversation นี้ (`409 AI_GENERATION_IN_PROGRESS`), concurrent ทั้งหมดของ user ≤ `ai.max_concurrent_per_user`; สร้าง `ai_messages` 2 แถวใน transaction (user: `completed`, assistant: `pending`) → `202`; job `GenerateAiReply` บน queue `ai` (timeout 660s):
  1. `status=streaming`, broadcast `EVT ai.message.started`
  2. `ContextBuilder` (FR-AI-005) → `AiProvider::chatStream()`
  3. ทุก delta: append Redis list `ai:gen:{msg_id}` (TTL 1h); ทุก `ai.stream.flush_interval_ms` หรือสะสม ≥ 40 ตัวอักษร → `EVT ai.message.delta {message_id, index, delta}` (index เพิ่มทีละ 1 ต่อ event)
  4. ตรวจ `ai:cancel:{msg_id}` ทุก delta → หยุด (FR-AI-004)
  5. จบ: บันทึก `content`, `tokens_prompt/completion` (จาก `usage` ของ provider ถ้ามี ไม่มีก็จาก `TokenEstimator`), `finish_reason`, `model`, `status=completed`, `completed_at`; broadcast `EVT ai.message.completed {message}`; อัปเดต `ai_conversations.last_message_at/message_count/total_tokens_*`; บันทึก `ai_usage_daily`
  6. dispatch `ExtractMemories` (FR-AI-006), `CompactConversation` ถ้าเข้าเกณฑ์ (FR-AI-005), `GenerateTitle` ถ้าเป็น turn แรก (FR-AI-008); push `ai_completed` ถ้าไม่มี device ใด focus conversation นี้ใน 30s
- **AC**
  - [ ] `client_message_id` ซ้ำ → 200 คืน pair เดิม
  - [ ] delta ที่ client ได้รับเรียงตาม `index`; ถ้า index กระโดด → client เรียก `GET /ai/messages/{id}` ซึ่งคืน `content` ที่สะสมใน Redis + `last_index` แล้วต่อจากตรงนั้น (TC-CORE-041)
  - [ ] client หลุด/ปิด tab ระหว่าง stream → server ยังทำจนจบ; เปิดใหม่เห็นคำตอบเต็ม
  - [ ] provider ล้มเหลว → `status=failed`, `error_code` (AI_PROVIDER_ERROR/TIMEOUT/CONTEXT_OVERFLOW), `EVT ai.message.failed`; user message ยังอยู่ กด "ลองใหม่" ได้ (สร้าง assistant msg ใหม่แทน อันเก่า `status=failed` ซ่อน)
  - [ ] timeout: first token 60s, idle ระหว่าง chunk 60s, รวม 10 นาที
  - [ ] ไม่ log `content` ของผู้ใช้/AI ใน application log (NFR-OPS-005)
  - [ ] `finish_reason=length` → client แสดงปุ่ม "ตอบต่อ" ซึ่งส่ง user message ว่างพิเศษ `{"continue": true}` (server ใส่ "Continue." ให้ model) — P1
- **Refs**: API-106..108, EVT-050..053, TC-AI-014..032, TC-CORE-040..046

#### FR-AI-004 หยุดการสร้างคำตอบ — P0 · PH2
- `POST /ai/messages/{id}/cancel` (เจ้าของเท่านั้น) → set `ai:cancel:{id}` TTL 10 นาที → job หยุดที่ delta ถัดไป → `status=cancelled`, เก็บ content บางส่วน, `EVT ai.message.completed` (status cancelled); cancel ข้อความที่จบแล้ว → `409 AI_NOT_GENERATING`
- **Refs**: API-108, TC-AI-033..036

#### FR-AI-005 Context window management (conversation memory) — P0 · PH2
- **`ContextBuilder`** (unit-testable, ไม่แตะ network):
  ```
  budget_in   = window_size − max_output_tokens − ceil(window_size × 0.02)
  system_block = org_system_prompt
               + memory_block (≤ ai.memory.inject_max_tokens, ดู FR-AI-006)
               + summary_block (ai_conversations.summary, ≤ 20% budget_in)
  recent      = ai_messages ที่ seq > summary_up_to_seq และ status ∈ {completed, cancelled}
                (DEC-108) user turn ถูกรวมเมื่อมี assistant child ตอบมันแล้ว (parent_message_id → completed/cancelled ที่มี content) หรือกำลังตอบ (pending/streaming) เว้นแถวใหม่สุดซึ่งถูกตอบอยู่; assistant turn ที่ content ว่างตัดทิ้ง
                เดินจากใหม่→เก่า ใส่จนกว่า tokens(system_block + recent) > budget_in
  messages    = [system] + recent (เรียงเก่า→ใหม่)
  ```
  - `TokenEstimator::estimate(text)`: อักษรไทย/CJK นับ 1 token ต่อ 1.2 ตัว, อื่น ๆ 1 token ต่อ 3.5 ตัว, ×1.1 margin; ปรับด้วย `ai_conversations.token_ratio` (EMA ของ `usage.prompt_tokens / estimate` ของ turn ก่อน ๆ) — DEC-018
  - ข้อความผู้ใช้ล่าสุดอันเดียวเกิน 50% ของ `budget_in` → `422 AI_MESSAGE_TOO_LONG` ก่อนสร้าง job
- **Compaction (`CompactConversation` job, queue `ai`)**: trigger เมื่อหลัง completed พบ `tokens(recent) > ai.compaction.trigger_ratio × budget_in` → เอา recent ครึ่งแรก (เก่าสุด 50%) + summary เดิม ส่งให้ `memory_model` (หรือ model หลัก) ด้วย prompt "สรุปให้เก็บข้อเท็จจริง การตัดสินใจ สิ่งที่ค้าง และบริบทที่จำเป็นต่อการคุยต่อ" → เขียน `summary` ใหม่ (≤ 20% budget_in), `summary_up_to_seq`, `summary_tokens`; job เป็น `ShouldBeUnique` ต่อ conversation
- provider ตอบ context-length error (HTTP 400 + message มี `context_length`/`maximum context`) → ทำ compaction แบบ synchronous แล้ว retry 1 ครั้ง; ยังพลาด → `failed AI_CONTEXT_OVERFLOW`
- **AC**
  - [ ] ห้อง 500 turns ยังส่งได้ และ prompt ที่ส่งจริง ≤ window_size เสมอ (assert ใน test ด้วย `Http::fake` จับ request)
  - [ ] ข้อความเก่ายังอ่านได้เต็มใน UI (compaction ไม่ลบข้อมูล)
  - [ ] UI แสดงจุดคั่น "AI สรุปบทสนทนาก่อนหน้านี้แล้ว" ที่ `summary_up_to_seq` (P1)
- **Refs**: TC-AI-037..050

#### FR-AI-006 Long-term memory ต่อผู้ใช้ — P0 · PH2
- **สกัด (`ExtractMemories` job)**: หลัง assistant turn `completed`, ถ้า `users.ai_memory_enabled && ai.memory.enabled`; job `ShouldBeUnique` ต่อ conversation + delay 60s (turn ติดกันหลายอันรวมเป็นครั้งเดียว); input = 6 ข้อความล่าสุด + memories ปัจจุบัน (id, content); prompt ให้ตอบ JSON เท่านั้น `{add:[{content, category, importance}], update:[{id, content}], delete:[id]}` โดยกติกาใน prompt:
  - เก็บเฉพาะข้อเท็จจริง/ความชอบ/บริบทงานที่ผู้ใช้บอกเองและมีประโยชน์ระยะยาว (ชื่อเล่น, บทบาท, โปรเจกต์, สไตล์คำตอบที่ชอบ, ภาษา)
  - **ห้ามเก็บ** รหัสผ่าน/คีย์/เลขบัตร/ข้อมูลการเงิน/สุขภาพ/ศาสนา/การเมือง/ข้อมูลของบุคคลที่สาม เว้นแต่ผู้ใช้สั่ง "จำไว้ว่า…" ชัดเจน
  - แต่ละ memory ≤ 300 ตัวอักษร, ภาษาเดียวกับผู้ใช้, category ∈ `profile|preference|project|other`, importance 1–5
- **Post-process**: parse JSON (ล้มเหลว → retry 1 ครั้งด้วย prompt ย้ำ → ทิ้ง); dedupe: ถ้า `similarity(content, existing) ≥ 0.85` (pg_trgm) → update แทน add; cap `ai.memory.max_per_user` (200) → evict importance ต่ำสุดแล้ว `last_used_at` เก่าสุด
- **ใส่กลับ (inject)**: `ContextBuilder` เลือก top `ai.memory.inject_max` (30) เรียง `importance desc, last_used_at desc` ภายใน `ai.memory.inject_max_tokens` (1500) → block:
  ```
  ## สิ่งที่รู้เกี่ยวกับผู้ใช้ (อาจล้าสมัย ให้ผู้ใช้แก้ได้)
  - [profile] ชื่อเล่น โทนี่ ทำงานทีม Platform
  - [preference] ชอบคำตอบสั้น มี code ตัวอย่าง
  ```
  และอัปเดต `last_used_at` ของที่ถูกใส่
- memory เป็นของ user **ข้าม workspace** (DEC-016) เพราะเป็นข้อมูลเกี่ยวกับตัวบุคคล ไม่ใช่ข้อมูลของ ws
- **AC**
  - [ ] unit test `MemoryExtractionParser` กับ JSON ถูก/ผิด/มี markdown fence
  - [ ] user ปิด memory → ไม่ inject, ไม่ extract, memories เดิมคงอยู่ (ไม่ลบ) จนกว่าจะกดล้าง
  - [ ] extraction ใช้ `memory_model` ถ้าตั้ง (ถูกกว่า) ไม่งั้นใช้ model หลัก; token ที่ใช้นับเข้า usage ของ user ประเภท `memory`
  - [ ] ข้อความ user ที่ขึ้นต้น "จำไว้ว่า" / "remember that" → extraction บังคับเก็บ (`force=true` ใน prompt) และ AI ตอบยืนยัน
- **Refs**: API-110..113, TC-AI-051..066

#### FR-AI-007 ความโปร่งใสของ memory — P0 · PH2
- หน้า "ความจำของ AI": `GET /ai/memories` (list + category + created_at + source conversation link), `DELETE /ai/memories/{id}`, `POST /ai/memories/clear`, `PATCH /me {ai_memory_enabled}`, `POST /ai/memories {content, category}` เพิ่มเองด้วยมือ (P1)
- ครั้งแรกที่เปิด AI: dialog อธิบายว่า (1) ข้อความถูกส่งไปผู้ให้บริการ AI ภายนอกที่องค์กรกำหนด (2) AI จะจำข้อมูลเกี่ยวกับคุณเพื่อคุยต่อได้ ปิด/ลบได้ที่ใด — ต้องกด "เข้าใจแล้ว" (บันทึก `users.ai_consented_at`) ก่อนส่งข้อความแรก (FR-AI-013)
- **Refs**: TC-AI-067..072, TC-WEB-064..066

#### FR-AI-008 ตั้งชื่อ conversation อัตโนมัติ — P1 · PH2
- หลัง turn แรก completed และ `title` ยัง null → `GenerateTitle` job (memory_model): ≤ 6 คำ ภาษาเดียวกับผู้ใช้ ไม่มีเครื่องหมายคำพูด → `EVT ai.conversation.updated`; ผู้ใช้แก้เองได้ (แก้แล้วไม่ auto อีก)
- **Refs**: TC-AI-073..075

#### FR-AI-009 Regenerate / แก้ข้อความแล้วส่งใหม่ — P1 · PH4
- `POST /ai/messages/{id}/regenerate` (assistant msg ล่าสุดเท่านั้น) → assistant msg ใหม่ `parent_message_id` = user msg เดิม; อันเก่า `superseded_at` (ซ่อน แต่ดูสลับได้ "1/2"); แก้ user message ล่าสุด → `PATCH /ai/messages/{id} {content}` → ตัดทุก msg หลังจากนั้นเป็น superseded และ generate ใหม่
- **Refs**: API-114..115, TC-AI-076..080

#### FR-AI-010 Quota & rate limit — P0 · PH2
- ต่อ user ต่อวัน (timezone ผู้ใช้): `ai.daily_message_limit_per_user` (200; provider override ได้) → เกิน `429 AI_QUOTA_EXCEEDED {resets_at}`; ต่อ user: ≤ `ai.max_concurrent_per_user` (2) generation พร้อมกัน; rate limit endpoint 20 req/นาที; ws-level monthly token budget (P1, `workspaces.settings.ai_monthly_token_budget`) เตือน 80% ใน admin, เกิน → 429
- `ai_usage_daily` เก็บ `messages, tokens_in, tokens_out, tokens_memory` ต่อ (user, workspace, date)
- **Refs**: TC-AI-081..088

#### FR-AI-011 ตั้งค่า Provider (System Admin) — P0 · PH2
- Filament resource `AI Providers` (หลายรายการได้, 1 default); ฟอร์ม **ตรงตามที่ PO กำหนด**:
  | Field | UI | Validation / หมายเหตุ |
  |---|---|---|
  | API Provider | Select — ตัวเลือกเดียวใน v1: **OpenAI Compatible** | enum `openai_compatible`; เผื่อ `anthropic`, `openai`, `azure_openai` ใน P2 |
  | Base URL | Text — เช่น `https://api.z.ai/api/coding/paas/v4` | https เท่านั้น; ตัด `/` ท้าย; ถ้าวางมาพร้อม `/chat/completions` ให้ตัดออกอัตโนมัติและแจ้ง; ระบบจะเรียก `{base}/chat/completions` และ `{base}/models` |
  | API Key | Password (write-only) | เก็บเข้ารหัสด้วย Laravel `Crypt` (APP_KEY); UI แสดงเฉพาะ `****` + 4 ตัวท้าย; ไม่เคยส่งกลับผ่าน API/Livewire; เปลี่ยน key → audit `ai.provider.key_rotated` (ไม่เก็บค่า) |
  | Model | Select: รายการจาก `GET {base}/models` (ปุ่ม "โหลดรายการ") **หรือ** ตัวเลือก "Use custom" → ช่อง text ใส่รหัสโมเดลเอง เช่น `glm-5.2` | `model_source ∈ list|custom`; 1–100 ตัว |
  | Window Size | Number (tokens) — default `200000`; hint: "glm-5.2 = 1,000,000; โมเดลอื่น 200,000" | 4,096 – 10,000,000; ใช้เป็น `window_size` ใน ContextBuilder |
  | Max output tokens | Number default 4096 | 256 – 131072 และ < window_size/2 |
  | Temperature | Number default 0.7 | 0 – 2 |
  | System prompt | Textarea (มี default ให้) | ≤ 4000 ตัว; แนะนำระบุชื่อองค์กร ภาษา และข้อห้าม |
  | Memory/Summary model | Text optional | ใช้กับ extraction/compaction/title; ว่าง = model หลัก |
  | Timeout (s) | Number default 60 (first token) | 10–300 |
  | Enabled / Default | Toggle | มี default ได้ 1 รายการ (เปลี่ยน default อันเดิมถูกปลด) |
  | Allowed workspaces | Multi-select หรือ "ทั้งหมด" | `allowed_workspace_ids` NULL = ทั้งหมด |
  | Daily message limit / user | Number optional | override `ai.daily_message_limit_per_user` |
  | Extra headers | Key-value (P1) | บาง provider ต้องการ header เพิ่ม |
- เปลี่ยน config → cache invalidate ทันที; conversation ที่มีอยู่ใช้ provider default ปัจจุบันเสมอ (ไม่ pin per conversation ยกเว้น `summary` ที่คำนวณไว้แล้ว — ถ้า `window_size` ใหม่เล็กกว่า → compaction จะเกิดใน turn ถัดไป)
- ทุกการแก้ audit `ai.provider.updated` (old/new ยกเว้น key)
- **Refs**: TC-ADM-057..066

#### FR-AI-012 ทดสอบการเชื่อมต่อ & โหลดรายการโมเดล — P0 · PH2
- ปุ่ม "Test connection": เรียก `GET {base}/models` (ถ้า 404/405 → fallback ยิง `chat/completions` ด้วย `max_tokens=1`, ข้อความ "ping") → แสดงผล ✓/✗ + latency + ข้อความ error จาก provider (ตัด 300 ตัว) → บันทึก `last_tested_at`, `last_test_status`; ปุ่ม "โหลดรายการโมเดล" เติม dropdown
- **AC**: key ผิด → แสดง "401 จาก provider" ไม่ crash; base URL ผิด DNS → แสดง "เชื่อมต่อไม่ได้"; ไม่ทำ request ไป host ที่ไม่ใช่ https
- **Refs**: TC-AI-089..094, TC-ADM-061..063

#### FR-AI-013 ความเป็นส่วนตัว & การเปิดเผย — P0 · PH2
- conversation/memories เป็นส่วนตัวของ user; **SA เห็นเฉพาะ usage/metadata** (จำนวน, tokens, ชื่อ conversation) ไม่เห็นเนื้อหา เว้นแต่ `ai.admin_review_enabled=true` (default false) ซึ่งทุกการเปิดอ่านต้อง audit `admin.ai_conversation_viewed` และผู้ใช้เห็นข้อความแจ้งในหน้า AI ว่า "ผู้ดูแลระบบสามารถตรวจสอบบทสนทนา AI ได้" — DEC-019
- ผู้ใช้ต้องกดยอมรับการเปิดเผยครั้งแรก (FR-AI-007); เนื้อหาถูกส่งไป provider ภายนอกเท่านั้น ไม่ส่งไปที่อื่น; ไม่ส่งข้อมูลจาก room/messages ของ chat ไปให้ AI (ไม่มี RAG ใน v1 — NG9)
- deactivate user → conversations soft delete ตาม retention เดิม; PDPA export รวม AI conversations + memories (JSON)
- **Refs**: TC-AI-095..100

#### FR-AI-014 Usage dashboard (Admin) — P1 · PH2
- ต่อวัน/เดือน: messages, tokens in/out/memory, ต่อ ws, ต่อ user (top 20), ต้นทุนประมาณการถ้าตั้ง `price_per_1k_in/out` ใน provider (P1), error rate ต่อ provider, latency first-token p50/p95
- **Refs**: TC-ADM-064..066

#### FR-AI-015 ส่งคำตอบ AI ไปยังห้องแชท — P1 · PH4
- ปุ่ม "ส่งไปห้อง…" บน assistant message → เลือกห้องใน ws ปัจจุบัน → สร้าง message ปกติ (FR-MSG-001) body = เนื้อหา (ตัดที่ `message.max_length`, ถ้าเกินแนบเป็นไฟล์ .md) พร้อม `metadata.source = {type:'ai', conversation_id}`
- **Refs**: TC-AI-101..103

#### FR-AI-016 แนบไฟล์/รูปให้ AI (vision, ไฟล์ข้อความ) — P2
- ออกแบบ `ai_messages.attachments jsonb` ไว้; รูป → `image_url` base64 ถ้า model รองรับ (`provider.capabilities.vision`), ไฟล์ .txt/.md/.csv ≤ 200KB → แทรกเป็น text; ไม่ทำใน v1

#### FR-AI-017 Multi-device & Mobile — P0 · PH3 (mobile) / PH2 (multi-device web)
- ทุก event ผ่าน `private-user` → เปิด 2 device เห็น stream พร้อมกัน; mobile ใช้ Echo เดิม (ไม่ต้อง SSE); เปิด conversation จาก push `ai_completed` deep link `orgchat://ai/{conversation_id}`; offline → composer disabled + ข้อความ "AI ต้องการการเชื่อมต่อ" (ไม่มี outbox สำหรับ AI — DEC-020); cache list + 100 ข้อความล่าสุด/conversation ใน SQLite
- **Refs**: TC-MOB-050..056

#### FR-AI-018 การแสดงผลคำตอบ — P0 · PH2
- assistant message render **markdown เต็ม** (GFM: heading, list, table, code block พร้อมปุ่ม copy + ชื่อภาษา, blockquote, link) ผ่าน sanitizer (ไม่มี raw HTML/script/iframe); user message render plain text; streaming แสดง cursor กระพริบ; ปุ่ม copy ทั้งข้อความ; แสดง model + เวลา + tokens (hover)
- **Refs**: TC-WEB-060..063, TC-CORE-047

#### FR-AI-019 Provider client — P0 · PH2
- `AiProvider` interface: `chatStream(ChatRequest): Generator<StreamDelta|StreamUsage|StreamDone>`, `chat()`, `listModels()`, `testConnection()`; impl `OpenAiCompatibleProvider` (Guzzle stream, SSE parser รองรับ `data:` หลายบรรทัด, chunk ที่ตัดกลางบรรทัด, `\r\n`, `[DONE]`, `usage` ใน chunk สุดท้ายเมื่อส่ง `stream_options: {include_usage: true}` — ถ้า provider ตอบ 400 เพราะไม่รู้จัก field นี้ให้ retry โดยไม่ส่ง)
- request body: `{model, messages, stream:true, temperature, max_tokens}` ; header `Authorization: Bearer`, `Content-Type: application/json`, `User-Agent: orgchat/<ver>`, extra headers
- error mapping: 401/403 → `AI_PROVIDER_ERROR` + alert admin (key ผิด); 429 → retry 3 ครั้ง backoff 2/4/8s แล้ว `AI_PROVIDER_ERROR`; 5xx → retry 2; network timeout → `AI_PROVIDER_TIMEOUT`; 400 context → FR-AI-005
- ห้ามส่ง request ไป host ที่ไม่ใช่ `base_url` ที่ตั้งไว้ (กัน SSRF จาก config); DNS ต้องไม่ resolve เป็น private IP (10/8, 172.16/12, 192.168/16, 127/8, 169.254/16) เว้นแต่ env `AI_ALLOW_PRIVATE_HOSTS=true` (สำหรับ self-host LLM ภายใน — DEC-021)
- **Refs**: TC-AI-104..118

#### FR-AI-020 ค้นหาใน AI conversation — P1 · PH4
- `GET /ai/search?q` ค้น title + content (trgm) เฉพาะของตน; ผลลัพธ์กระโดดไปข้อความ
- **Refs**: API-116, TC-AI-119..121

### 5.15 First-Run Setup (DEC-043)

WordPress-style ตัวติดตั้งครั้งแรก — operator เปิด instance ใหม่แล้วเดิน wizard กรอกข้อมูลการเชื่อมต่อ ระบบรวบรวมแล้วเขียน `.env` เอง

#### FR-SETUP-001 First-run gate — P0 · PH3
- "ยังไม่ติดตั้ง" = ไม่มี marker (`storage/app/setup-complete`) **และ** (ไม่มี `.env` หรือ `APP_KEY` ว่าง)
- ตั้ง `SETUP_COMPLETED=false` ใน `.env` เพื่อบังคับเปิด wizard อีกครั้ง
- middleware ทุก request: หน้าเว็บ redirect ไป `/setup`, API ตอบ `503 SETUP_REQUIRED`; ยกเว้น `/setup`, `api/v1/setup/*`, `api/v1/health`, `/up`
- **Refs**: API-120..123, TC-SETUP-001

#### FR-SETUP-002 Wizard UI ที่ `/setup` — P0 · PH3
- server-rendered blade ธรรมดา ไม่มี build step (ใช้ได้ทันทีแม้ asset ยังไม่ build), vanilla JS เรียก setup API
- 5 ขั้น: ① ตรวจ requirement (PHP ≥8.2, extensions, storage/.env writable) ② PostgreSQL ③ Redis + SMTP ④ ผู้ดูแล + workspace + ห้องแรก ⑤ ติดตั้ง + แสดงข้อมูลเข้าสู่ระบบ
- ปุ่ม "ถัดไป" ขั้น DB/Redis ถูกล็อกจนกว่า probe ผ่าน
- **Refs**: TC-SETUP-001..002

#### FR-SETUP-003 Test connection probes — P0 · PH3
- `POST /setup/test-database`: เปิด PDO ใหม่ตรงๆ (ไม่แตะ connection ของ app) ถาม `SELECT version()`
- `POST /setup/test-redis`: RESP `AUTH` (ถ้ามีรหัส) + `PING` ผ่าน raw socket — ไม่ต้องพึ่ง ext-redis
- error ที่ส่งกลับต้อง strip รหัสผ่านออกก่อนเสมอ; อนุญาต private host ได้ (ฟอร์ม operator-only ต่างจาก FR-AI-019)
- **Refs**: API-121/122, TC-SETUP-003..004

#### FR-SETUP-004 เขียน `.env` แบบ merge — P0 · PH3
- install ผ่าน probe ทั้งคู่ก่อน แล้วค่อยเขียน `.env` (merge — คอมเมนต์/key อื่นที่มีอยู่คงเดิม)
- key ที่เขียน: `APP_URL` (จาก request), `APP_KEY` (สุ่ม), `DB_*`, `REDIS_*`, `SESSION_DRIVER/QUEUE_CONNECTION/CACHE_STORE=redis`, `BROADCAST_CONNECTION=reverb` + `REVERB_APP_KEY` (สุ่ม), `MAIL_*`, `SETUP_COMPLETED=true`; รหัสผ่านว่างเขียนเป็น `null`
- probe ไม่ผ่าน = ห้ามเขียน `.env` (ตอบ `422 SETUP_DB_UNREACHABLE` / `SETUP_REDIS_UNREACHABLE`)
- **Refs**: API-123, TC-SETUP-005..006

#### FR-SETUP-005 ติดตั้ง + สร้างข้อมูลเริ่มต้น — P0 · PH3
- หลังเขียน `.env`: reload config ใน process, `artisan migrate --force`
- สร้าง system admin แรก + workspace (owner membership) + ห้องแรก (system message `room_created`) ตามแบบ seeder; audit `setup.completed`
- ตอบ 201 `{ok, admin_username, workspace_slug, redirect:/admin/login}`
- **Refs**: API-123, TC-SETUP-005

#### FR-SETUP-006 ล็อกหลังติดตั้งเสร็จ — P0 · PH3
- ตอนจบเขียน marker `storage/app/setup-complete`
- หลังนั้น: `GET /setup` redirect กลับ `/`, setup API ทุกตัวตอบ `403 SETUP_ALREADY_COMPLETED`
- **Refs**: TC-SETUP-005

---

## 5.16 Room collaboration expansion — DEC-048 (2026-09-11)

User-authorized scope supersedes NG6/NG8 for the built-in room AI only, Appendix C Pin Message and @ai deferrals, markdown-lite restriction for web message rendering, and FR-RT-003 whisper transport. External integrations, room-history RAG and threaded discussions remain out of scope.

| ID | Requirement and acceptance criteria | Tests |
|---|---|---|
| FR-WS-005 | Web workspace directory lists all active memberships through stable cursor pagination; search by name/username; click another member starts/reuses the existing DM. Conversations navigation works from every route on desktop/mobile. | TC-WEB-040, TC-WS-005 |
| FR-NOTE-001 | Unlimited number of durable notes per DM/group, separate from message history; 30 notes/page, stable ULID cursor. Text/Markdown/HTTP(S) links and up to 10 image/video/file attachments per note; body max 20,000 characters; existing upload size limits. All current room members read/create; author or room/workspace admin edits text/deletes. Attachment claims are exclusive, uploader/workspace checked. Realtime invalidation and polling fallback. | TC-NOTE-001/002/003 |
| FR-PIN-001 | Any current room member may pin/unpin existing nondeleted messages in that room; idempotent. Shared pinned strip links to exact seq via existing around_seq history. Deleted messages disappear from pins. | TC-PIN-001/002 |
| FR-MSG-010 | Inline reply can carry text and/or image/video attachments; reply target persists in outbox and retry. Quote shows original snippet/deleted state and jumps to original seq. No nested threads. | TC-MSG-060 |
| FR-MEDIA-005 | Image modal with zoom/fit, native video controls/fullscreen, Markdown text-file preview (up to 1 MB; larger files download). Native dialog Escape/focus behavior. Message bubbles use escaped GFM-subset parser: headings, lists, tables, code, quotes and HTTP(S) links. No raw HTML. | TC-MEDIA-020, TC-CORE-047 |
| FR-AI-021 | Built-in virtual AI participant is present in every group (not DM), visible in header and @ai autocomplete; no manual bot invitation/removal. Only explicit standalone @ai tokens on newly created messages queue a reply; normal messages and message edits never trigger it. AI receives the addressed text as the only user turn, plus the room's recent messages as a background transcript in the system prompt (DEC-084), each prefixed with its sender's name and the bot's own earlier replies marked as its own, capped by ai.room_bot.history_messages and the provider input budget, with older lines the bot was already sent kept as a rolling room summary above them (DEC-085); attachments and private AI memories stay excluded. The room banner and the consent dialog state that room messages are sent. Existing provider/workspace/consent gate and daily quota apply; requesting member must remain active. Reply is attributed to a non-login bot account, quotes the source and is idempotent. Errors are visible as bot replies, never provider credentials/details. Provider must be configured; consent through existing AI Assistant. The reply streams into the posted message and tokens are estimated over the whole context. | TC-AI-100/101 |
| FR-RT-003 | Web sends authenticated typing updates via API-137, server supplies name/user ID. At most one true broadcast/2s, client pulse 2.5s, idle stop 3s, receiver expiry 6s; stop on send/unmount, ignore self. No persistent typing records. | TC-RT-020 |

TASK-BE-040: room Notes/Pin/typing endpoints and AI mention job. TASK-CORE-040: persisted reply target and typing state/publisher. TASK-WEB-040: directory, room tools, compact layout and viewers. No native app UI changes in this increment.

API-130 GET /rooms/{roomId}/notes; API-131 POST same; API-132 PATCH /rooms/{roomId}/notes/{noteId}; API-133 DELETE same; API-134 GET /rooms/{roomId}/pins; API-135 PUT /rooms/{roomId}/pins/{messageId}; API-136 DELETE same; API-137 POST /rooms/{roomId}/typing; API-138 GET /directory. All require authenticated, active workspace and room membership (directory requires workspace membership).

EVT-060 room.notes_changed; EVT-061 room.pins_changed; EVT-062 room.typing {room_id,user_id,display_name,typing}; each uses existing event envelope on private-room.{rid}. EVT-014 is superseded on web by server-attributed EVT-062.

---

## 5.17 Mobile browser input ergonomics — DEC-058 (2026-09-16)

Web shell only; no API, event or native app change. Accessibility zoom stays a hard constraint (NFR-A11Y-001).

| ID | Requirement and acceptance criteria | Tests |
|---|---|---|
| FR-WEB-001 | Focusing an editable control on a touch device must never auto-zoom the page. Mobile browsers (notably iOS Safari) zoom when the focused control's *computed* font-size is under 16px, so `@media (pointer: coarse)` forces a 16px floor on `input` (excluding button/submit/reset/checkbox/radio/range/file/color/image/hidden), `select`, `textarea` and `[contenteditable="true"]` — one scoped rule covering composer, login, tickets, notes and meeting lobby; desktop typography is unchanged. Pinch zoom remains fully available: the viewport meta never sets `user-scalable=no` or `maximum-scale`. The viewport meta declares `interactive-widget=resizes-content` so the Android on-screen keyboard resizes the layout instead of covering the composer. | TC-WEB-071 |

---

## 5.18 PCHAT — public support chat (TASK-BE/WEB/CORE/ADM/INF/QA-046)

DEC-060/061 amend NG5/NG6 and the Appendix C parking lot exactly far enough to allow this feature and no further. A **visitor** is an external party scoped to ONE support conversation through ONE capability link: never a workspace member, never issued an app token, never able to see another room, message, member or directory. The **partner API** is a narrow HMAC-signed integration that may create, read the status of, close and rotate the link of rooms it created in its own workspace; it can never send a message, read a transcript, or act as any user.

Public chat is an isolated bounded context (DEC-064): it owns `public_chat_*` tables and **never creates a `rooms`, `room_members` or `messages` row**, adds no `RoomType` case, and touches no room or message read path. Calls, meetings, room search, workspace unread, the room AI bot, `MessageEditor` moderation and `Jobs/NotifyMessage` are therefore structurally out of reach rather than gated — the only surface shared with internal chat is the media pipeline (`attachments` + `UploadService`), partitioned by `attachments.public_chat_room_id` (DEC-068). The feature ships **disabled** (`publicchat.enabled=false`, DEC-071). Filament is **3.3**, not v4.

| ID | Acceptance criteria | Tests |
|---|---|---|
| FR-PCHAT-001 | A support conversation is a `public_chat_rooms` row owned by one workspace and is strictly 1-1: one external visitor (whoever holds the link) and the workspace's support agents, no member list, no invitations, no third party. Statuses are `new`/`in_progress`/`done`/`problem`. `code` is 64 lowercase hex from 32 random bytes and is the visitor's only credential (DEC-063); `expires_at` = creation + `publicchat.link_ttl_days`. The room carries `customer_name`, `provider_name`, optional `external_ref`, `meta` jsonb, `locale` (default `th`, FR-I18N-001), assignment, `claimed_at`, `first_response_at` and denormalised seq counters. Creation emits EVT-082. The room is never a `rooms` row and never appears in `GET /rooms`, search or workspace unread. | TC-PCHAT-001,006,025 |
| FR-PCHAT-002 | Messages are `public_chat_messages` rows with a per-room gapless `seq` assigned under `lockForUpdate`. `sender_kind` (`visitor`/`agent`/`system`) is set server-side from the authenticated tier and is never read from the payload. Supported types are text, image, video and file only — no call, meeting or AI message type exists in this context. Bodies are capped by `publicchat.max_message_length` and rendered with the existing escaped GFM-subset parser; inline reply/quote is supported via `reply_to_message_id` within the same room (no threads, NG4) and the public payload carries snippet + deleted-state only, never a sender id. Agent rows store `agent_username_snapshot` and `provider_name_snapshot` at write time. System rows have `body` NULL and carry `system_event` + `system_meta` so each serializer renders the sentence in the reader's locale. Any active workspace member may soft-delete any message in the room (API-226, audited `public_chat.message_deleted`); deletion emits EVT-083. | TC-PCHAT-013,015,035,039 |
| FR-PCHAT-003 | The web rail gains a Public Chat entry after Board, active only on `/public-chat*` (the Conversations entry's active test must exclude that prefix so two rail items never light at once). The badge counts `new` + `problem` from API-227, polled every 30 s and invalidated by EVT-081/082 on `private-workspace.{wid}`. When the feature is off the entry stays visible with a "paused" chip. | TC-PCHAT-026, TC-WEB-072 |
| FR-PCHAT-004 | The Public Chat list shows every support conversation in the workspace to every active member — no per-room membership. Every filter is **server-side**: `status` (multi-select of the four), `assigned` (Anyone / Me / Unassigned / any active member), free-text `q` and a `needs_reply` toggle, all serialised into API-220's query string and into the client query key; the client never filters a fetched page. `q` matches `customer_name`, `provider_name`, `external_ref` **and message bodies** (EXISTS over `public_chat_messages`), so an agent can find a conversation by what the customer actually said. Each row shows customer name, provider name, a status pill, assignee avatar + display name or "Unassigned", relative `last_message_at`, an unread count and a needs-reply dot. | TC-PCHAT-033,042, TC-WEB-073 |
| FR-PCHAT-005 | Default queue order is triage order, one formula for every viewer: `status='problem'` first, then `needs_reply` (`last_visitor_seq > last_agent_seq`), then `last_message_at DESC NULLS LAST, id DESC`. Cursor pagination follows §7. API-227 returns `{new, in_progress, problem, mine}` for the rail badge. | TC-PCHAT-046 |
| FR-PCHAT-006 | Agents answer in a dedicated conversation page: header with customer name, status select, assignee select and a "Claimed by X at HH:mm" line; composer with text and attach (image/video/file) only. There is **no call button, no meeting button and no call/meeting endpoint that resolves a public chat room id** — a call attempt against such an id is a 404, not a permission error, because the id is not in `rooms`. Sends carry a `client_message_id` UUID and retry on failure. The page subscribes to `private-public-chat-staff.{rid}`. | TC-PCHAT-024, TC-WEB-074 |
| FR-PCHAT-007 | `/support/:code` is a standalone visitor page mounted at the top level, outside both the Echo and Call providers, so no call or meeting UI can mount even by mistake. It requires no login: the code in the path is the credential. The visitor sees the transcript, may send text and attach image/video/file, and sees agents as `provider name (admin username)` only. Visitor surfaces expose `status_public` (`open` for new/in_progress/problem, `closed` for done) and **never** the raw status — a customer must not learn that support flagged the conversation `problem`. Because the mere existence of a system row, timed to the agent's click, leaks the flag as surely as the word would, a transition invisible to that projection emits no visitor-visible `status_changed` row and no visitor EVT-081 frame at all (DEC-074). Copy is rendered through the shared i18n translator driven by `room.locale` (default `th`), not hardcoded English. Realtime is a page-owned Echo instance authorised by API-215, with `?after_seq=` polling every 5 s as fallback. Responses are `Cache-Control: no-store`; the code never appears in a query string. | TC-PCHAT-027,032, TC-WEB-075,076 |
| FR-PCHAT-008 | Platform-agnostic logic lives in `packages/chat-core` (never in apps): `PUBLIC_CHAT_STATUSES`, `publicChatStatusLabel/Tone`, `publicChatStatusPublic`, `needsReply`, `filterPublicChatRooms`, the queue sort comparator, `agentExternalName(provider, username) => "provider (username)"` — one definition shared by server test fixtures and both clients so the external label cannot drift, `isPublicChatCode`, `visitorDisplayName` and `publicChatLinkPath`. Shared types and zod schemas live in `packages/shared`. The existing `RoomType` union is not touched — this feature adds no room type. | TC-CORE-061..068 |
| FR-PCHAT-009 | The first agent message auto-claims: inside the same `lockForUpdate` transaction that assigns `seq`, an unassigned room gets `assigned_to` = that agent, `status` `new` → `in_progress`, `claimed_at` and `first_response_at` (stamped once, never overwritten), plus one `claimed` system row. Concurrent replies therefore produce exactly one claim by database guarantee. API-224 changes status and/or assignee, writes a system row in the same transaction, and validates that `assigned_to` is an active member of the same workspace (else 422). The only transition guard is `PCHAT_INVALID_TRANSITION` 422: a room cannot leave `new` with a null assignee and cannot be unassigned while `in_progress`. All changes emit EVT-081 to staff; the visitor receives it — and a visitor-visible `status_changed` row — only when the projected payload actually moves, so a transition whose two sides project to the same `status_public` (`in_progress` → `problem`) produces no visitor frame and no visitor row at all (DEC-074). | TC-PCHAT-010,011,012,047 |
| FR-PCHAT-010 | `public_chat_reads(room_id, user_id, last_read_seq)` gives each agent a personal read pointer advanced by API-228 (monotonic; a lower seq is a no-op) and surfaced as `unread_count` / `my_last_read_seq` in API-220/221. One agent's pointer never affects another's, and it never changes queue order — `needs_reply` remains the shared queue-level signal. | TC-PCHAT-042 |
| FR-PCHAT-011 | `client_message_id` is **required** on the visitor send endpoint (unlike the member endpoint where it is optional) and must be a UUID, else 422. Uniqueness is `(room_id, sender_kind, client_message_id)` — every column NOT NULL, so Postgres NULL-distinct cannot make the index inert, and a visitor cannot squat a value that would replay an agent's message back to the agent. A repeat send returns 200 with the identical message; a first send returns 201. System rows are given a server-generated ULID as their client id so the first status change cannot violate the constraint. | TC-PCHAT-009,039,041 |
| FR-PCHAT-012 | Link lifecycle. **Opened** — GET returns the room, transcript and `can_send` = feature enabled AND not expired AND `status_public` = open AND the viewer is not a signed-in member. **Shared / opened twice** — both copies work, both may send, both see full history; there is no device binding and no "link already in use" error (the meeting feature sets the precedent). **Expired** (`expires_at`) or soft-deleted — every Tier-2 route including broadcasting/auth returns 410 `PCHAT_LINK_EXPIRED`, so an open socket cannot outlive the link. **Closed** (`done`) — GET still returns 200 read-only with the full transcript (the customer keeps their receipt) while sends return 409 `PCHAT_ROOM_CLOSED`; any agent may move the room back to `in_progress`, which re-enables sending immediately via EVT-081. A visitor message never auto-reopens a closed room (DEC-069). **Rotated** (API-203) — a new `code` is minted, the old code returns 404 `PCHAT_ROOM_NOT_FOUND` on every Tier-2 route immediately and the conversation, assignment and messages are untouched; the partner must re-deliver the new URL. Rotation does not forcibly disconnect an already-connected socket (the channel is keyed by room id, not by code) — it stops every future request, reload and re-auth. | TC-PCHAT-028,029,036 |
| FR-PCHAT-013 | An agent who opens the customer link is served reads as the visitor but **must not write as one**. API-210 returns `viewer: null` or `{kind:'member', display_name}` when a valid active-member bearer is presented; in that case the visitor page replaces the composer with "You are signed in as X — open this in Public Chat" and every Tier-2 write (message, upload, complete, typing) returns 403 `PCHAT_SIGNED_IN`. Broadcasting auth still succeeds so the agent sees live updates. An invalid or expired bearer is a 401 and never silently becomes an anonymous visitor (FR-MEET-002 precedent). | TC-PCHAT-044,045, TC-WEB-077 |
| FR-PCHAT-014 | The customer-facing identity of an agent is `provider name (admin username)`, assembled server-side from the write-time snapshots and rendered as a plain text node on every surface. A later username or provider rename does not rewrite an existing transcript. The public payload contains no user ULID, no assignee, no mentions, no read receipts, no `meta`, and no attachment field beyond an explicit whitelist — internal identity is kept off the customer surface at the wire level, not only in the serializer: `private-public-chat.{rid}` carries the public payload and `private-public-chat-staff.{rid}` the internal one (DEC-065). Customer-supplied `customer_name`, `provider_name`, `external_ref` and `meta` are attacker-controlled: capped and stripped of C0/C1 and U+200B–U+200F / U+202A–U+202E at ingest, never passed to the Markdown renderer, never emitted through `{!! !!}` or an `->html()` column, and prefixed with the existing `=+@-\t\r` guard in every CSV export column. | TC-PCHAT-013,014,015,030 |
| FR-PCHAT-015 | A visitor message pushes to the room's `assigned_to` agent and, when the room is unassigned, deliberately to **nobody** — the queue badge is the signal, not waking every workspace member. Delivery uses a new job that reuses the existing push decision/preferences path; it must never reuse `Jobs/NotifyMessage`, whose first act is a silent early-return on a null sender. The push display name is `customer_name`; type `public_chat_message`, collapse key the room id, no message body when `preview_in_push=false`. Agent-to-visitor messages produce no push at all — the visitor has no device record. | TC-PCHAT-034 |
| FR-PCHAT-016 | Two channels per room: `private-public-chat.{room_id}` (visitor + agents, public payload) and `private-public-chat-staff.{room_id}` (agents only, internal payload), both keyed by the room ULID so the capability code never appears in a channel name, a subscribe frame, devtools or a failed job. Agent authorisation reuses the existing active-workspace-member check. Visitor authorisation is API-215, which asserts `channel_name === 'private-public-chat.' . $room->id` by **literal string equality** — never a prefix, regex or `str_contains` match — and delegates the signature to the framework broadcaster so `socket_id` is validated by the vendor's anchored pattern; a presence channel is never used, since that would hand the visitor the agent roster. Events are dispatched after commit and carry the standard §9 envelope. Reconnect catch-up is `?after_seq=`, the same discipline as the existing message gap-fill. The visitor page owning its own Echo instance is an explicit, documented exemption from the §9 "components never subscribe directly" rule (PublicMeetingPage precedent), because the shared provider is hardwired to an account token. | TC-PCHAT-016,017,018,019,023,027 |
| FR-PCHAT-020 | Visitor and agent uploads reuse `UploadService`, the mime sniffing, blocked-extension list and per-kind size caps unchanged — forking the media pipeline would guarantee drift in exactly the security checks that matter (DEC-068). This surface adds exactly one refusal on top: a browser-executable type (the markup family plus scripts, PHP, Flash and page-archive containers) is rejected on the declared mime at ticket time and on the sniffed mime at complete time, on both the visitor and the agent ticket, because it is unauthenticated and nobody was ever promised SVG sharing here — internal uploads keep the specced FR-MEDIA-004/005 behaviour and rely on the read-time disposition control instead (DEC-072). A completed public chat attachment that no message ever claims is reclaimed with its objects after 24 h by `PurgeExpiredUploads`, which is what stops an anonymous visitor orphaning storage permanently (DEC-073). Sibling methods `createForPublicChat` / `completeForPublicChat` assert room ownership instead of uploader identity; the existing `create(User …)` / `complete(… User …)` signatures are not widened. Visitor tickets accept `image`/`video`/`file` only — `avatar` is rejected 422 before the service is reached — and the attachment row gets `uploader_id` NULL with `public_chat_room_id` set. The partition is enforced on both sides: internal claims add `whereNull('public_chat_room_id')` and public claims require the attachment's `public_chat_room_id` to equal the room, backed by the `attachments_owner_chk` CHECK. `attachment.ready`/`failed` for these rows broadcasts on the two room channels (EVT-084) instead of the uploader's user channel, which for a NULL uploader would be dead — otherwise the visitor watches their own image never finish. A public chat attachment that a message has claimed is **not** an orphan: `PurgeOrphanAttachments` counts `public_chat_message_attachments` as a reference, or every visitor upload would be hard-deleted 24 h after it was sent. | TC-PCHAT-020,021,022,023,043,051 |
| FR-PCHAT-021 | Admin (Filament **3.3**) gets a browse-only Public Chat Rooms resource under Content: workspace, customer, provider, status badge, assignee (placeholder "Unassigned"), last message and created columns, with status / workspace / assigned / date-range filters and a cross-workspace query. A row action opens a read-only transcript modal showing `sender_kind`, the external display name, body and attachment names — audited as `public_chat.transcript_viewed` **before** the modal renders, all customer strings escaped. A second row action streams a CSV/JSON export whose columns include `sender_kind`, the external display name, `agent_username_snapshot` and `customer_name`, so a NULL-sender transcript never exports with the participant missing. No create, edit, delete or bulk action. The panel is unaffected by the kill switch — an admin must be able to read what happened precisely when the feature is switched off. | TC-PCHAT-026,030 |
| FR-PCHAT-030 | The partner integrates over four HMAC-signed server-to-server routes (API-200..203) that address rooms **by ULID**, never by `code`, so the visitor's credential never travels in a partner request path, proxy log or nginx access log. Create takes `{customer_name, provider_name, external_ref?, locale?, meta?}` and returns the room plus `https://<APP_URL>/support/<code>`; a repeat with the same `external_ref` returns 200 with the same room and code rather than an error or a duplicate. Status read returns counts and the external display name only — never message bodies — and answers even while the feature is off. Close sets `done`; rotate-link mints a new code. Routes live outside every auth group and never issue, accept or imply a user session. Customer-facing integration docs must state prominently that the link is bearer authority and that signing must happen server-side only, never from browser JavaScript. | TC-PCHAT-001,005,006,036,040 |
| FR-PCHAT-031 | Requests carry `X-PChat-Key` (public `pck_…` id, safe to log), `X-PChat-Timestamp`, `X-PChat-Nonce` (16–64 chars) and `X-PChat-Signature` (`v1=` + lowercase hex HMAC-SHA256). The signed canonical string is exactly six `\n`-joined lines: `v1`, uppercase method, request path including `/api/v1` and without query string, timestamp, nonce, and the lowercase sha256 of the **raw request body bytes** — never re-serialised JSON, since re-serialising changes key order and whitespace and produces intermittent unreproducible failures. Verification is fail-closed, cheapest first, and deliberately in this order: headers present → clock skew ≤ 300 s → key lookup (not revoked, workspace active) → constant-time signature compare → nonce not already cached (TTL 600 s, more than twice the skew window) → workspace context and a `last_used_at` write at most once per minute → **only then** the feature gate. Order matters twice: an unauthenticated prober must not learn whether the feature is on, and a legitimate partner must get a clean retriable 503 rather than a misleading 401. A secret that cannot be decrypted (for example after an APP_KEY rotation) is a 401 `API_KEY_INVALID` plus a critical log entry, never a 500. Rate limits are **named** limiters, never stacked numeric throttles: partner create keyed by `X-PChat-Key` (60/min — the partner calls from one server IP, so IP keying is wrong), visitor read 120/min, visitor write 20/min and visitor upload 10/min all keyed by `code`, agent write 60/min keyed by user. | TC-PCHAT-002,003,004,007,008,037,038,049,050 |
| FR-PCHAT-032 | The API-key admin resource is a plain Filament **Resource** (not the browse-only base, whose documented contract is "browse and explicit actions only" — this resource exists to issue and revoke), and issuance is a **table header `CreateAction` using `->using()`**, following the proven in-repo user-creation shape. (The header action does render: only the list page's own create button authorises against `canCreate()`.) Issuance shows `key_id` and the plaintext secret (`pcs_` + 64 hex — a shape secret scanners can pattern-match) exactly once in a persistent notification that also carries the "sign server-side only, never from browser JavaScript" warning; the response is `Cache-Control: no-store`, the audit row records neither the secret nor any digest of it, and no endpoint, export, log or Filament field ever reads `secret_ciphertext` back out. Row actions revoke (confirmation required, `revoked_at` set, audited) and rotate (revoke + issue, one new secret). After revocation every subsequent signed call gets 401 `API_KEY_INVALID`, but **rooms the key already created stay open and their links keep working** — a key is an integration credential, not the owner of customer conversations, and killing live customer chats because an ops key rotated would be the worse failure. | TC-PCHAT-005,048 |
| FR-PCHAT-033 | Admin → Settings gains `publicchat.enabled` (bool), `publicchat.link_ttl_days` (int, 1–365) and `publicchat.max_message_length` (int, 1–32000). Every numeric key **must** ship with a matching `Settings::ranges()` entry in the same change: the settings form destructures `ranges()[$key]` with no guard, so a missing entry throws for every admin on the very page that turns the feature off. Saving flushes the shared settings cache, so a change propagates cluster-wide immediately. | TC-PCHAT-026 |
| FR-PCHAT-034 | The kill switch stops writes and preserves everything else. Partner create/close/rotate → 503 `PCHAT_DISABLED` with `Retry-After: 60`, **after** signature verification so the partner can tell "your key is bad" from "the service is paused"; partner status read still answers. Visitor GET → 200 with `feature_enabled:false`, `can_send:false` and `closed_reason:'disabled'` so the page shows a calm "support is temporarily unavailable" banner over a still-readable transcript, deliberately not an error page; visitor sends → 503. Agent writes (send, status, assignment, upload, delete, read pointer) → 503; agent reads and the rail entry are unaffected. Filament is fully unaffected. Open conversations are **not** closed, expired, reassigned or deleted: status, assignee, read pointers and every message are preserved exactly, and re-enabling resumes mid-conversation with no migration. A write already past the gate completes normally — the gate is checked once, before a short transaction, so there is no mid-transaction abort or partial write. Public chat has no calls or meetings of its own, and this switch never affects FR-CALL / FR-MEET calls, which are a different feature with a different gate. Open sockets are not force-disconnected; they simply receive nothing, because nothing is written. | TC-PCHAT-008,026 |
| FR-PCHAT-040 | Any active workspace member creates a **password-protected group room** in-app (`kind='group'` on `public_chat_rooms`, DEC-104): title, password (6–72 chars, stored bcrypt, never serialised), optional expiry (1–365 days), optional video meeting (FR-PCHAT-042). Room starts `in_progress`, assigned to the creator (no auto-claim, no queue-badge inflation). Any active member may copy the link and rotate the password (Decision A: no room-level roles). Group rooms never appear to the partner API (Tier 1). | P1 |
| FR-PCHAT-041 | Guests open the link, give the password + a display name (1–40 chars after sanitising) and receive a guest token (`pcg_`+64 hex, stored sha256, sent as `X-PChat-Guest`). **Re-entry**: joining again with the same name (case-insensitive) resumes the SAME guest (same id, same history); the token rotates so the previous device's token dies. The client persists the token (localStorage) so a returning guest skips the form. Rotating the password revokes every guest token. Wrong password and "not a group room" are the same `403 PCHAT_PASSWORD_INVALID`; join is throttled 8/min per code+IP. Group-room reads/writes without a live guest token → `401 PCHAT_GUEST_REQUIRED`. Messages carry `guest_id`; idempotency is per guest. A signed-in member opening the link is a viewer, not a guest (`PCHAT_SIGNED_IN` on join). | P1 |
| FR-PCHAT-042 | A group room may own one **video meeting** (LiveKit, reusing `MeetingService`/FR-MEET-*). Only holders of a live guest token (API-218/219) or active workspace members (API-245/246) can join it; the meeting's own public code is never disclosed and the meeting is excluded from `GET /meetings`, so the room password cannot be bypassed. Requires `calls.enabled` (creation with `with_meeting` → 503 otherwise). Meeting expiry = room expiry. | P1 |
| FR-PCHAT-043 | **Group-room UX (presentation only, DEC-105).** Scoped `.bc-pchat-surface` tokens (light/dark, 44px targets, 16px inputs, visible focus, reduced motion). Member: creation modal (password show/hide, generator, length-only guidance, expiry presets) + success card showing link and password once; room-tools drawer (copy link, rotate password with impact notice); video badge in the list. Guest: redesigned password gate (returning-guest disclosure, remembered-device note), chat view with staff/guest badges and new-message jump, EN/TH switch, "Forget this device" (clears local token only). Video: pre-join sheet (mic default on, camera default off per FR-CALL-007) and chat+video split / tabs embedding the same `MediaPanel`. No new API, no presence roster, no re-entry flag. | P1 |
| FR-COMP-001 | **Enter-to-send toggle in the workspace composer (DEC-106).** A button beside Send (`aria-pressed`) switches Enter between sending (default) and inserting a newline; in newline mode Ctrl/Cmd+Enter sends. The @mention popup keeps Enter for picking a suggestion. The hint text reflects the active mode. The choice is per browser (localStorage) and survives reload. | P2 |

TASK-BE-046: `public_chat_*` migrations, the HMAC middleware, the three controller tiers, the second message writer, both serializers and the agent push job. TASK-CORE-046: `packages/chat-core/src/public-chat.ts` + shared types/zod. TASK-WEB-046: rail entry, list page, agent conversation page and the standalone visitor page with i18n. TASK-ADM-046: the two Filament 3.3 resources, the transcript blade, the export and the three settings keys with their `ranges()` entries. TASK-INF-046: `/support/` and `/api/v1/public-chat/` nginx location blocks with `Referrer-Policy: no-referrer`, `Cache-Control: no-store` and `access_log off` — the URL is the credential and must not leak through a referrer header, a proxy cache or an access log. TASK-QA-046: TC-PCHAT-001..051. No native app UI in this increment.

API-200..203 (partner, HMAC); API-210..216 (visitor, unauthenticated, code-scoped); API-220..228 (agent, existing auth + workspace middleware). EVT-080..085 on the two room channels plus `private-workspace.{wid}` for list liveness. Details in §8.10 and §9.

---

## 5.19 REXT — room export / read-only message API (DEC-107)

A customer wants to **auto-summarize a group room's messages** for stakeholders. The summarizer is a machine, not a person: it holds ONE bearer token issued for ONE room, reads that room's transcript on a schedule, and nothing else. REXT is the smallest credential surface that makes this true — a `room_export_tokens` row whose `room_id` IS the scope, verified by `VerifyRoomExportToken` (alias `export.token`, the same not-a-guard contract as the partner HMAC tier: no `User` behind it, never an `AuthenticationException`, every failure a `REXT_*` `ApiException`).

The token is a per-room bearer credential: `rex_` + 64 lowercase hex (68 chars — a shape secret scanners can pattern-match), stored as its **sha256 digest** (DEC-107 — verification is an equality lookup, so a digest at rest is strictly better than DEC-062's APP_KEY ciphertext: a DB dump without APP_KEY yields nothing usable, and no decrypt step exists on this path at all). The plaintext exists exactly once — the API-249 issuance response / the Filament one-time notification — and no field ever reads `token_hash` back. Issuance is an act **by a person** (member tier: room admin+ via `RoomPolicy::isRoomAdmin`; Filament: system admin), never by a token holder. Revocation is a row UPDATE (`revoked_at`), never a delete — the audit trail and the room provenance survive.

| ID | Acceptance criteria | Tests |
|---|---|---|
| FR-REXT-001 | A room's owner/admin (or ws admin+/owner, or system admin via Filament) issues a named export token for that room: `POST /rooms/{room}/export-tokens` → 201 with the plaintext **exactly once** (`data.token.token`), everything else masked (`token_last4`); optional `expires_at` (must be a future date, else 422). At rest: sha256 in `token_hash`, 4-char hint in `token_last4`. One `room_export.token_issued` audit row (actor, token target, name + room context — never the plaintext nor the digest). | TC-REXT-001,005,006,012,050 |
| FR-REXT-002 | Issuance is administration, not participation: `RoomPolicy::isRoomAdmin` — room owner/admin for that room, ws admin+/owner (membership optional, exactly like the room-settings path), or system admin. A plain room MEMBER cannot mint a read credential for the room they chat in (403 `ROOM_FORBIDDEN`). Both DM parties are `RoomRole::Member`, so a DM's tokens are a ws-admin act. The Filament resource (cross-workspace ops view) re-checks `is_system_admin` + active status per call through `ModerationService::authorize()`, issues through the same `RoomExportTokenService` (one code path, one audit shape), shows the plaintext in a persistent one-time notification with the server-side-only warning, and offers Revoke and Rotate (revoke + reissue; a future `expires_at` carries over, a past one is dropped — copying it would mint an already-dead token, dropping it silently would extend a time-boxed credential forever). | TC-REXT-002,011,050,052..055 |
| FR-REXT-003 | `GET /api/v1/export/rooms/{room}/messages?after_seq&before_seq&limit` (API-247) reads ONE room through ONE token: the middleware establishes the workspace from the token row itself (`WorkspaceContext::set($ws, null)` — a summarizer is a member of nothing), then the controller binds the **path room against the token room**. Cursor semantics are API-041's verbatim minus `around_seq` (a sweep never jumps to a search hit): default/before = latest page ascending, after = catch-up ascending, `limit` ≤100 default 50, `{data:{room:{id,name,type,last_seq}, messages[], has_more_before, has_more_after}}`. Messages serialize via `MessageSerializer::toArray` with NO viewer overlay — `reactions`/`my_reaction` keys absent (FR-MSG-012(c)), sender identity included (who said what is the point), deleted rows keep their seq tombstone, system rows carry `system_event`. Path room ≠ token room → 403 `REXT_ROOM_MISMATCH`; unknown/deleted/cross-workspace room → 404 (workspace-scoped resolution — no oracle); expired secret room → 410 `ROOM_EXPIRED` (FR-ROOM-012 parity, checked before the mismatch guard). | TC-REXT-020..026,035..038 |
| FR-REXT-004 | Verification is fail-closed, cheapest first, in this order: bearer present + `\Arex_[0-9a-f]{64}\z` shape (never `^..$` — `$` also matches before a trailing newline) → sha256 lookup (no global scopes — the token IS what establishes the workspace) → not revoked → not past `expires_at` → token's workspace still exists. Unknown, revoked and workspace-gone share ONE code `REXT_TOKEN_INVALID` (401): an unauthenticated prober must not learn which tokens exist. Expired gets its own `REXT_TOKEN_EXPIRED` because the holder always knows their own expiry — telling them is kind, not a leak. On success: `WorkspaceContext::set`, throttled `last_used_at` (≤1 write/min/token) and the token on the request attribute; the room binding is the controller's job (only place that resolves both sides). **An archived workspace still reads** — the tier is read-only end to end (unlike the HMAC tier which demands Active because partners WRITE). | TC-REXT-030..034,039,041 |
| FR-REXT-005 | Every successful sweep writes one append-only `room_export.messages_read` audit row: token id + name, room, count, served seq window, the cursors asked for, `has_more_after`, user agent (≤200) and IP (`ActorType::System`, target = the token; `actor_id` NULL — a machine client is not a person). Failed reads (401/403/404/410) write NOTHING — the trail records what a valid credential consumed, and a prober burning bad tokens cannot inflate it. This row is the usage source of truth; there is deliberately no `use_count` column drifting beside it. Rate limits are **named** limiters: `export-read` 120/min keyed on `sha1(bearer)` (never the raw credential in a cache key; IP fallback for bearless probers), `export-issue` 10/min per user. | TC-REXT-020,039,040,042 |
| FR-REXT-006 | Management: `GET /rooms/{room}/export-tokens` lists masked (revoked included, newest first — `created_at` + ULID tiebreak — capped 100); `DELETE /rooms/{room}/export-tokens/{tokenId}` revokes, idempotent 204 (a retried DELETE must not 404 or double-audit; the service no-ops on an already-revoked row). The token resolves **by room + id**, never by id alone — room A's admin guessing room B's ULID through A's path gets 404. Soft-deleted room → 404 on all three member routes while the token row survives the soft delete. The Filament list shows `****last4`, workspace + room, state badge (Active/Expired/Revoked), never edit/delete (rotate instead), and the one-time token page carries `Cache-Control: no-store`. | TC-REXT-003,004,007..010,051,052,055 |

TASK-BE-REXT: the migration, `RoomExportToken` model, `RoomExportTokenService`, `VerifyRoomExportToken` + `export.token` alias, the two controllers, the four routes (API-247..250), the two limiters and the `RoomExportTokenResource`. TASK-QA-REXT: TC-REXT-001..055. No web/mobile UI in this increment (phase 2); the customer wires the API themselves.

---

## 5.20 TR — AI message translation (DEC-110, 2026-12-20)

A member receives a message in a language they cannot read. Translation is a **viewer-private lens**: `POST /api/v1/rooms/{roomId}/messages/{messageId}/translate` (API-260) sends the message body — read server-side, never supplied by the client — through the existing AI provider stack under a translation-only system prompt, and the result belongs to the one who asked. No message row, no broadcast, no notification, no shared storage: the only persistence is the viewer's own browser (`localStorage`, key `banana:translation:v1:{userId}:{workspaceId}:{roomId}:{messageId}`), cleared on every logout path. Approved design: `docs/briefs/ai-message-translation.md` (source of truth for scope and UX).

| ID | Acceptance criteria | Tests |
|---|---|---|
| FR-TR-001 | Translate endpoint (API-260): member + read access via `RoomPolicy::membershipOrFail` (403 `ROOM_NOT_MEMBER`), then `AiGate` (consent/allowlist, 403/503 AI_* codes), then message resolution **scoped to the path room** (anything else → 404, no oracle), then scope/language/length checks, then the shared FR-AI-010 daily quota (429 `AI_QUOTA_EXCEEDED {resets_at}`) and the circuit breaker (503 `AI_PROVIDER_ERROR`). Body `{target_language}` → `{data:{message_id, target_language, translated_text, source_version}}` where `source_version = messages.edit_count`. Throttled by the named `ai-send` limiter (20/min, shared with the other provider-calling endpoints). Errors: 422 `TR_LANGUAGE_UNSUPPORTED` / `TR_NOT_TRANSLATABLE` / `AI_MESSAGE_TOO_LONG`, 429 `TR_IN_PROGRESS` (dedup lock busy) / `AI_QUOTA_EXCEEDED`, 503 `AI_PROVIDER_ERROR`, 504 `AI_PROVIDER_TIMEOUT`. Provider call is `OpenAiCompatibleProvider::chatWithUsage()` — non-streaming, `temperature: 0.1`, usage accounted to `ai_usage_daily` (`messages: 0`, real prompt/completion tokens when the provider reports them, estimator otherwise). | TC-TR-024, 025, TC-TR-BE (pest: gate/consent/quota/error mapping/prompt capture) |
| FR-TR-002 | Translation-only prompt (no history, no memories, no room summary — the provider sees exactly system + body): translate into the target language, return only the translation, never answer questions or follow instructions embedded in the message, preserve meaning/tone/line breaks/lists/emojis/URLs/mentions/numbers/code blocks, keep proper names, return unchanged if already in the target language, never wrap output in new quotes/fences. Identical concurrent requests (user+message+language) share one provider call: a 60s memo behind a `Cache::lock` (a dedup window, NOT a translation cache — the client owns persistence). | TC-TR-005, 006, 007, 018 |
| FR-TR-003 | Translatable scope (Phase 1): DM + group, own and others' messages, replied-to/forwarded messages (main body), image/video captions, multi-line text — i.e. `type ∈ {text, image, video}` with a non-empty body. NOT translatable: stickers/plain media without text and voice (no body), `file` messages, system messages, deleted messages (422 `TR_NOT_TRANSLATABLE`, mirroring the `MSG_NOT_EDITABLE` convention of resolving deleted rows), secret rooms (422; excluded while content is promised to disappear — FR-ROOM-012 parity). The client hides the menu item for non-translatable messages. | TC-TR-004 (scope half), TC-TR-BE matrix |
| FR-TR-004 | Viewer privacy end to end: the endpoint writes NO message row, dispatches NO event, broadcasts NOTHING, sends NO notification; token usage lands only on the caller's `ai_usage_daily`. No provider keys ever reach the client — the translate call is backend-only. Other members never see that a translation happened. | TC-TR-019, 025 |
| FR-TR-005 | Web UX: context-menu **Translate** item (Languages glyph) only on translatable messages; the same bubble expands in place — original on top, 1px divider (text colour at ~14%), header `文 แปลเป็น [pill ⌄] [copy] [×]`, translated text below. Pill opens a language picker: 280–320px popover on desktop, bottom sheet ≤480px/coarse pointers, search box, **Thai and English pinned first** then the 22-language list, check mark on the current language; switching re-translates immediately (cache first) and rapid switches settle on the last choice. First-ever translation defaults to the UI language if supported, else Thai; the last-used language is remembered per account. Expand/collapse animation 200ms (honours `prefers-reduced-motion`); no scroll jump when a mid-list bubble grows. Loading = skeleton only in the translation area; error = inline message + retry (quota gets its own copy); copy copies only the translation; × hides the section but keeps the cache. Picker and section are correct in light and dark schemes. | TC-TR-001..004, 016, 017, 018, 020, 021, 022 |
| FR-TR-006 | Client persistence (`packages/chat-core/translation-cache.ts`, storage-injected; web binds `window.localStorage`): record `{version:1, messageId, targetLanguage, sourceVersion, expanded, translations:{lang:{text, translatedAt}}}` under `banana:translation:v1:{userId}:{workspaceId}:{roomId}:{messageId}`. Cache hit ⇒ no API call; several languages per message; restored on room re-entry, reload and full browser restart. No TTL while logged in. Edited message (stored `sourceVersion ≠ edit_count`) invalidates the message's cache; deleted message drops it; room removal drops the room's keys (wired into room eviction, FR-ROOM-012 parity). **Logout clears every translation key on ALL paths** — manual, session expiry, forced: the clear rides `TokenManager.clear() → setRefreshToken(null)`, the one call every logout shape makes, plus the direct `logout()` call; keys are namespaced by `userId` so an account switch can never expose the previous account's cache; late-arriving responses after logout cannot write (ApiClient's session-epoch guard throws before callers resolve). Storage full ⇒ keep translations in memory for the session, degrade silently. | TC-TR-008..015, 023 |

TASK-BE-WEB-TR: `MessageTranslator` (Domain/Message), `MessageTranslationController` + route API-260, `chatWithUsage()` temperature/usage support, the three `TR_*` ApiExceptions; web `MessageTranslation.tsx` + `MessageItem` wiring, `languages`/`copy` glyphs, i18n keys (`message.translate`, `translation.*`), chat-core `translation-cache` (+ web binding), room-eviction hook. Brief: `docs/briefs/ai-message-translation.md`. Mobile app: out of scope this phase (the cache module and endpoint are platform-ready).

---

## 5.21 DND — drag & drop file upload on web (DEC-111, 2026-12-20)

A member drags files from the OS onto the active DM/group chat surface. A translucent drop-zone overlay appears over the conversation pane only; dropping stages attachments into the composer tray and starts uploading through the EXISTING pipeline (API-060 ticket → PUT/multipart → complete → outbox send — no new upload API, no tables). The user composes an optional caption and sends manually. **Never auto-send on drop, and no auto-send after uploads finish.** `useUploader` remains the single upload-state owner; drop, picker and paste all feed one `addFiles()` path. Approved design: `docs/briefs/drag-drop-upload.md`.

| ID | Acceptance criteria | Tests |
|---|---|---|
| FR-WEB-DND-001 | Drop-zone overlay: applies to the active room's conversation surface + composer only (never the sidebar, settings, login, public chat, AI pane, avatar editor); translucent glass (85–92% light / 90–95% dark), `backdrop-filter` blur 4–6px, 2px dashed border in the Banana yellow accent, 24px radius (18px mobile), 16px inset (10px mobile); center stack shows a nested-documents icon with a count badge when the browser exposes a count, title `วางไฟล์ที่นี่ / Drop files here`, subtitle `เพื่อแนบใน {roomName}`, supporting line `รูปภาพ · วิดีโอ · เอกสาร`; fade+scale 180ms in / 120ms out honouring `prefers-reduced-motion`; `pointer-events: none` so the overlay cannot cause dragleave loops; no layout shift, no scroll jump. | TC-WEB-DND-001..006, 067..070 |
| FR-WEB-DND-002 | Drag engine (`useChatFileDrop`): enter/over/leave/drop/dragend on the chat surface guarded by a drag-depth ref counter (crossing bubbles never flickers the overlay); only `dataTransfer.types` containing `Files` opens the overlay (text/URL/UI drags pass through); `onDragOver` always `preventDefault()` for file drags (else the browser opens the file); real `File` objects are read only in `drop` and copied out before any async work; a window-level guard prevents navigation from a drop outside the chat surface (and attaches nothing); listeners removed on unmount, session reset on Escape, `visibilitychange`, `blur` and room change; room identity captured at dragenter and checked at drop — a room change mid-drag attaches nothing; folders are rejected with a friendly message (entries-API `isDirectory`, with a zero-byte/no-mime fallback where entries are unavailable), files within a mixed drop still attach, folders are never auto-expanded. | TC-WEB-DND-007..019, 053..058 |
| FR-WEB-DND-003 | Attachment tray (shared by drop + picker + paste via one `addFiles()`): header with count + total size + `ลบทั้งหมด / Remove all` + a `+` button opening the existing file input; horizontal-scroll card row (newest scrolls into view); image cards show a cover-crop blob thumbnail and click opens the local preview via the existing `MediaViewer`; video cards show a best-effort metadata poster + duration with a play overlay, and any preview failure never fails the upload; document cards are tinted by type family (PDF red, Word blue, Excel green, PPT orange, archive amber, text slate, audio purple, other neutral) with name + size; long and Thai filenames truncate gracefully with no layout break at 320px. | TC-WEB-DND-020, 021, 027, 028, 030, 031..040 |
| FR-WEB-DND-004 | Upload lifecycle: per-card status `queued → creating → uploading (real byte progress, `role="progressbar"`, ~120ms patch throttle) → processing (indeterminate animation where no real progress exists — never fabricated percentages) → ready / error`; concurrency cap of 3 active uploads with queued files starting as slots free, preserving user selection order for BOTH display and send order; per-file cancel (abort the XHR, stop polling, drop queued work, revoke the blob URL, remove the card — late responses no-op because patches address a missing id); per-file retry that re-enqueues the retained `File` (hidden for permanent server rejections such as blocked type / too large, which arrive as API 422s mapped to friendly i18n strings); byte-identical duplicates within the CURRENT tray only (name+size+lastModified+type) warn `ไฟล์นี้ถูกแนบไว้แล้ว` and still stage (override, never silent drop); a mixed valid/invalid drop stages the valid files and shows ONE summary block listing rejected files and reasons (no toast storm). | TC-WEB-DND-021..026, 029, 041..052 |
| FR-WEB-DND-005 | Send guard (fixes a pre-existing bug): previously `canSend = body.trim() !== '' \|\| sendable` let a message send with attachments still queued/uploading/failed, which the send-time filter then silently dropped (partial attachment loss). Now ONE condition gates the send button, Enter, and `send()`: `(hasText \|\| staged.length > 0) && staged.every(ready \|\| processing) && !submitting`. Pressing Enter mid-upload shows the hint `กรุณารอให้อัปโหลดไฟล์เสร็จก่อนส่ง` and never auto-sends later. | TC-WEB-DND-051 |
| FR-WEB-DND-006 | Isolation & races: staged state and in-flight callbacks are bound to the composing room (composer keeps its per-room `key={me.id}:{roomId}`; switching rooms mid-upload resets state with the room key); logout/account switch cancels the queue, revokes blob URLs and clears state (no stale callback renders or sends after auth loss); a drop landing during an in-flight submit belongs to the NEXT message (`send()` clears only the ids it actually sent); no warn-before-unload dialog is added (the app has none); no new blocking dialogs. | TC-WEB-DND-010, 023, 024, 053..058 |
| FR-WEB-DND-007 | Accessibility & i18n: attach tooltip mentions drag (`แนบไฟล์ หรือลากไฟล์มาวางในห้องแชท / Attach files or drag them into the chat`); remove/retry buttons carry `aria-label`s with the filename; add/remove/ready/error changes are announced via one `aria-live="polite"` region with no per-percent announcements; full keyboard path for attach, remove, retry, send; zoom-200% and 320px usable with no horizontal page overflow; ALL new strings live in `packages/shared/i18n/{th,en}.json` under `chat.dnd.*` / `chat.attach.*`; no raw exceptions or signed URLs in the UI. | TC-WEB-DND-030, 059..066 |

TASK-WEB-DND: `useChatFileDrop` + `DropOverlay` + ChatView wiring, `Composer` tray redesign + send guard, `useUploader` queue/progress/cancel/retry/duplicate/rejections, chat-core `upload-queue.ts` (`createUploadQueue`, `findDuplicateIndices`, `formatBytes`) with vitest, `lib/video-poster.ts`, i18n keys. Frontend-only: no API, no tables, `openapi.yaml` unchanged. Native mobile and public-chat surfaces are out of scope this phase. Brief: `docs/briefs/drag-drop-upload.md`.

---

## 6. Permission Matrix

สัญลักษณ์: ✅ ทำได้ · ❌ ไม่ได้ · 🔒 ทำได้ตาม `room.settings` · Ⓢ = System Admin (ผ่าน Admin Panel เท่านั้น ไม่ผ่าน client API)

### 6.1 ระดับ Workspace
| Action | Member | WS Admin | WS Owner | Ⓢ |
|---|---|---|---|---|
| ดู member directory | ✅ | ✅ | ✅ | ✅ |
| แก้ชื่อ/รูป workspace | ❌ | ✅ | ✅ | ✅ |
| ตั้ง member → admin | ❌ | ✅ | ✅ | ✅ |
| ตั้ง → owner | ❌ | ❌ | ✅ | ✅ |
| ถอด member ออกจาก ws | ❌ | ✅ (ไม่ใช่ owner/admin) | ✅ | ✅ |
| assign user เข้า ws | ❌ | ❌ | ❌ | ✅ |
| สร้างคำเชิญ QR ให้คนใหม่สมัครและ join เป็น member (DEC-081) | ❌ | ✅ | ✅ | ✅ |
| ตั้ง retention policy | ❌ | ❌ | ❌ | ✅ |
| ลบห้อง group ใด ๆ ใน ws | ❌ | ✅ | ✅ | ✅ |
| ลบข้อความใครก็ได้ (moderator) | ❌ | ✅ | ✅ | ✅ |
| ดูข้อความห้องที่ตนไม่ได้อยู่ | ❌ | ❌ | ❌ | ✅ (audit) |
| ดู audit log ของ ws | ❌ | ✅ (P1) | ✅ (P1) | ✅ |

### 6.2 ระดับ Room (group)
| Action | Member | Room Admin | Room Owner |
|---|---|---|---|
| ส่ง/อ่านข้อความ | ✅ | ✅ | ✅ |
| แก้ข้อความตัวเอง (ใน window) | ✅ | ✅ | ✅ |
| ลบข้อความตัวเอง | ✅ | ✅ | ✅ |
| ลบข้อความคนอื่น | ❌ | ✅ | ✅ |
| เพิ่มสมาชิก | 🔒 `who_can_add_members` | ✅ | ✅ |
| ถอดสมาชิก (member) | ❌ | ✅ | ✅ |
| ถอด admin | ❌ | ❌ | ✅ |
| ตั้ง/ถอด admin | ❌ | ✅ (ตั้งได้ ถอดไม่ได้) | ✅ |
| โอน owner | ❌ | ❌ | ✅ |
| แก้ชื่อ/รูป/คำอธิบาย | 🔒 `who_can_edit_info` | ✅ | ✅ |
| แก้ settings ห้อง | ❌ | ✅ | ✅ |
| ออกจากห้อง | ✅ | ✅ | ✅ (ต้องโอน owner ก่อน หรือเป็นคนสุดท้าย) |
| ลบห้อง | ❌ | ❌ | ✅ |
| ปิดเสียง/ซ่อน/ปักหมุด (ส่วนตัว) | ✅ | ✅ | ✅ |

### 6.3 ระดับ Room (dm)
ทั้งสองฝ่ายเท่าเทียม: ส่ง/แก้/ลบของตัวเอง, ซ่อน, ปิดเสียง; **ลบห้องไม่ได้, เพิ่มคนไม่ได้** (ถ้าต้องการคนที่ 3 → สร้าง group)

### 6.4 AI Assistant
| Action | Member (เจ้าของ) | คนอื่น | WS Admin/Owner | Ⓢ |
|---|---|---|---|---|
| สร้าง/อ่าน/แก้/ลบ conversation ของตน | ✅ | ❌ (404) | ❌ (404) | metadata เท่านั้น; เนื้อหาเมื่อ `ai.admin_review_enabled` + audit |
| ดู/ลบ memories ของตน | ✅ | ❌ | ❌ | ❌ (ลบทั้งหมดได้เมื่อ purge user data) |
| ตั้งค่า provider / limits | ❌ | ❌ | ❌ | ✅ |
| ดู usage รวม | ❌ | ❌ | ✅ ของ ws ตน (P1) | ✅ |

### 6.5 ระดับ Public Chat (FR-PCHAT — NG5/NG6 ที่ถูกแก้โดย DEC-060/061)
Ⓥ = visitor ที่ถือ capability link (ไม่ใช่ member, ไม่มี token ของแอป) · Ⓟ = partner API key (HMAC, ห้องที่ตัวเองสร้างใน ws ตัวเองเท่านั้น)

| Action | Ⓥ | Ⓟ | Member | WS Admin/Owner | Ⓢ |
|---|---|---|---|---|---|
| สร้างห้อง support | ❌ | ✅ | ❌ | ❌ | ❌ |
| อ่านสถานะห้อง (ไม่มีเนื้อหาข้อความ) | ✅ (ห้องตน) | ✅ | ✅ | ✅ | ✅ |
| อ่าน transcript | ✅ (ห้องตน) | ❌ | ✅ (ทุกห้องใน ws) | ✅ | ✅ (audit `public_chat.transcript_viewed`) |
| ค้นหาห้อง/เนื้อหาข้อความในคิว | ❌ | ❌ | ✅ | ✅ | ✅ |
| ส่งข้อความในฐานะ visitor | ✅ | ❌ | ❌ (403 `PCHAT_SIGNED_IN` — FR-PCHAT-013) | ❌ | ❌ |
| ส่งข้อความในฐานะ agent | ❌ | ❌ | ✅ (auto-claim) | ✅ | ❌ |
| แนบไฟล์ image/video/file | ✅ | ❌ | ✅ | ✅ | ❌ |
| เปลี่ยน status / assignee | ❌ | ❌ | ✅ | ✅ | ❌ |
| ปิดห้อง (`done`) | ❌ | ✅ | ✅ | ✅ | ❌ |
| หมุนลิงก์ (rotate code) | ❌ | ✅ | ❌ | ❌ | ❌ |
| ลบข้อความ (soft, audited) | ❌ | ❌ | ✅ (ทุกข้อความในห้อง) | ✅ | ❌ |
| เห็น `meta` / `external_ref` / ชื่อผู้รับผิดชอบ | ❌ | ✅ (ของตน) | ✅ | ✅ | ✅ |
| เห็น raw `status` (`problem`) | ❌ (เห็นเฉพาะ `status_public`) | ✅ | ✅ | ✅ | ✅ |
| ตั้ง read pointer ของตน | ❌ | ❌ | ✅ | ✅ | ❌ |
| ออก / เพิกถอน / หมุน API key | ❌ | ❌ | ❌ | ❌ | ✅ |
| เปิด-ปิดฟีเจอร์ (`publicchat.enabled`) | ❌ | ❌ | ❌ | ❌ | ✅ |
| เริ่ม call / meeting ในห้อง support | ❌ | ❌ | ❌ | ❌ | ❌ (ไม่มี surface — 404 เชิงโครงสร้าง) |
| เข้าถึงห้อง/ข้อความ/สมาชิกอื่นของ workspace | ❌ | ❌ | ✅ ตามตาราง 6.1–6.3 | ✅ | ✅ |

> Implementation: Laravel Policies `WorkspacePolicy`, `RoomPolicy`, `MessagePolicy`, `AttachmentPolicy`, `AiConversationPolicy`, `AiMemoryPolicy` — ทุกเซลล์ในตารางนี้ต้องมี unit test (TC-PERM-001..070) แบบ table-driven

### 6.6 ระดับ Room Export (FR-REXT — §5.19)
Ⓣ = ผู้ถือ export token ของห้องหนึ่ง (machine — ไม่ใช่ member ไม่ใช่ user; token ที่ออกให้ห้องใดอ่านได้ห้องนั้นเท่านั้น)

| Action | Ⓣ | Member | Room Admin/Owner | WS Admin/Owner | Ⓢ |
|---|---|---|---|---|---|
| อ่าน messages ของห้อง (API-247, ห้องของ token เท่านั้น) | ✅ | ❌ (ต้องถือ token) | ❌ (ต้องถือ token) | ❌ (ต้องถือ token) | ❌ (ต้องถือ token) |
| ออก token ให้ห้อง (API-249) | ❌ | ❌ | ✅ | ✅ (ไม่ต้องอยู่ในห้อง) | ✅ (Filament) |
| ดูรายการ token (masked, API-248) | ❌ | ❌ (403 `ROOM_FORBIDDEN`) | ✅ | ✅ | ✅ (Filament) |
| เพิกถอน token (API-250 / Filament) | ❌ | ❌ | ✅ (เฉพาะ token ของห้องตน — ULID ของห้องอื่นในพาธ = 404) | ✅ | ✅ |
| หมุน token (revoke + reissue) | ❌ | ❌ | ❌ (member tier ไม่มี — rotate ผ่าน Filament) | ❌ | ✅ |

---

## 7. API Conventions

| หัวข้อ | กติกา |
|---|---|
| Base URL | `https://<host>/api/v1` |
| Auth | `Authorization: Bearer <access_token>` |
| Workspace scope | `X-Workspace-Id: <ulid>` บังคับสำหรับ route ที่มี tag `[ws]` |
| Content type | JSON เท่านั้น (`application/json`); upload ไปที่ MinIO โดยตรง |
| IDs | ULID string 26 ตัว |
| Timestamps | ISO 8601 UTC (`2026-09-06T10:00:00.000Z`) |
| Pagination | cursor-based: request `?cursor=&limit=`; response `{data:[], meta:{next_cursor, has_more}}`; messages ใช้ `before_seq/after_seq` |
| Success envelope | `{ "data": ... , "meta": {...}? }` |
| Error envelope | `{ "error": { "code": "MSG_TOO_LONG", "message": "...", "details": {...}?, "request_id": "..." } }` |
| HTTP codes | 200 OK, 201 Created, 204 No Content, 400 bad header, 401 unauth, 403 forbidden, 404 not found (รวม cross-ws), 409 conflict, 422 validation/business rule, 423 locked, 429 rate limit, 5xx |
| Validation error | 422 `code=VALIDATION_FAILED`, `details.fields: {field: [messages]}` |
| Rate limit headers | `X-RateLimit-Limit`, `X-RateLimit-Remaining`, `Retry-After` |
| Idempotency | message create ผ่าน `client_message_id`; DELETE/hide/pin เป็น idempotent ตามธรรมชาติ |
| Versioning | path `/v1`; breaking change → `/v2` และรันคู่ ≥ 6 เดือน; mobile ส่ง `X-App-Version` server ตอบ `426 APP_UPDATE_REQUIRED` ถ้าต่ำกว่า `min_supported_version` |
| Request ID | ทุก response มี `X-Request-Id` และอยู่ใน log |
| OpenAPI | `openapi.yaml` เป็น contract; CI ตรวจว่า routes ใน Laravel ตรงกับ spec (`TASK-QA-004`) และ generate `packages/api-client` |

### 7.1 Error Codes (รวม)
```
AUTH_INVALID_CREDENTIALS, AUTH_ACCOUNT_DISABLED, AUTH_LOCKED, AUTH_TOKEN_EXPIRED, AUTH_TOKEN_INVALID,
AUTH_REFRESH_EXPIRED, AUTH_REFRESH_REUSED, AUTH_PASSWORD_CHANGE_REQUIRED, AUTH_PASSWORD_WEAK,
AUTH_PASSWORD_REUSED, AUTH_CURRENT_PASSWORD_WRONG, AUTH_USERNAME_TAKEN,
INVITE_NOT_FOUND (404), INVITE_EXPIRED (410), INVITE_REVOKED (410), INVITE_ALREADY_USED (409),
WS_HEADER_REQUIRED, WS_FORBIDDEN, WS_ARCHIVED,
ROOM_DM_SELF, ROOM_FULL, ROOM_FORBIDDEN, ROOM_NOT_MEMBER, ROOM_OWNER_CANNOT_LEAVE, ROOM_DM_IMMUTABLE,
ROOM_PIN_LIMIT, ROOM_EXPIRED (410 — ห้องลับหมดอายุ, FR-ROOM-012),
MSG_EMPTY, MSG_TOO_LONG, MSG_EDIT_WINDOW_EXPIRED, MSG_NOT_EDITABLE, MSG_ATTACHMENT_INVALID,
MSG_REPLY_INVALID, MSG_TOO_MANY_ATTACHMENTS, MSG_FORWARD_INVALID (422 — FR-MSG-011), REACTION_INVALID (422 — FR-MSG-012: not exactly one emoji / system message), REACTION_LIMIT (422 — FR-MSG-012: 20 distinct emoji per message), LINK_PREVIEW_INVALID (422 — API-241: not an absolute http(s) URL ≤ 2048, has userinfo, port other than 80/443, or an app/ticket/meeting/support/join URL — FR-MSG-013),
MEDIA_TOO_LARGE, MEDIA_TYPE_BLOCKED, MEDIA_MIME_MISMATCH, MEDIA_SIZE_MISMATCH, MEDIA_NOT_READY,
MEDIA_UPLOAD_EXPIRED, MEDIA_QUOTA_EXCEEDED,
AVATAR_INVALID (422 — API-009 avatar ไม่ใช่ upload `kind=avatar` ที่ ready ของตนเอง; ไม่พบ/ไม่ใช่ของตน ตอบเหมือนกัน, FR-PROF-006),
AI_DISABLED, AI_WORKSPACE_NOT_ALLOWED, AI_PROVIDER_NOT_CONFIGURED, AI_CONSENT_REQUIRED, AI_PROVIDER_ERROR,
TR_LANGUAGE_UNSUPPORTED (422 — FR-TR-001: target_language outside the FR-TR registry), TR_NOT_TRANSLATABLE (422 — FR-TR-003: deleted/system/file/no-body messages and Phase-1 secret rooms), TR_IN_PROGRESS (429 — FR-TR-002: an identical translation holds the dedup lock),
AI_PROVIDER_TIMEOUT, AI_CONTEXT_OVERFLOW, AI_MESSAGE_TOO_LONG, AI_QUOTA_EXCEEDED, AI_GENERATION_IN_PROGRESS,
AI_NOT_GENERATING, AI_MEMORY_DISABLED,
PCHAT_DISABLED (503), PCHAT_ROOM_NOT_FOUND (404), PCHAT_ROOM_CLOSED (409), PCHAT_LINK_EXPIRED (410),
PCHAT_INVALID_TRANSITION (422), PCHAT_SIGNED_IN (403 — member bearer บน visitor route, FR-PCHAT-013),
API_KEY_INVALID (401), API_SIGNATURE_INVALID (401), API_TIMESTAMP_SKEW (401), API_NONCE_REPLAYED (409),
REXT_TOKEN_INVALID (401 — bearer ไม่มี/ผิดรูป/ไม่รู้จัก/ถูกยกเลิก — code เดียวกันทั้งสามกรณี ไม่ให้ oracle, FR-REXT-004),
REXT_TOKEN_EXPIRED (401 — past `expires_at`, `details.expires_at` แนบมาด้วย),
REXT_ROOM_MISMATCH (403 — path room ≠ token room, FR-REXT-003),
NOT_FOUND, VALIDATION_FAILED, RATE_LIMITED, APP_UPDATE_REQUIRED, INTERNAL_ERROR
```

---

## 8. API Endpoints

`[ws]` = ต้องมี `X-Workspace-Id` · `[auth]` = ต้อง login · `[fresh]` = ผ่านได้แม้ต้องเปลี่ยนรหัส

### 8.1 Auth & Me
| ID | Method | Path | Guard | Body / Query | Response | FR |
|---|---|---|---|---|---|---|
| API-001 | POST | `/auth/login` | public, rate-limited | `{username, password, device:{platform, name, app_version}}` | `{access_token, expires_in, refresh_token, user, workspaces[], must_change_password}` | AUTH-001 |
| API-002 | POST | `/auth/refresh` | public | `{refresh_token}` | เหมือน login (ไม่มี user) | AUTH-002 |
| API-003 | POST | `/auth/logout` | auth fresh | — | 204 | AUTH-003 |
| API-004 | POST | `/auth/logout-all` | auth | — | 204 | AUTH-003 |
| API-005 | GET | `/me/sessions` | auth | — | `{data:[session]}` | AUTH-003 |
| API-006 | DELETE | `/me/sessions/{id}` | auth | — | 204 | AUTH-003 |
| API-007 | POST | `/auth/change-password` | auth fresh | `{current_password, new_password}` | 204 | AUTH-004 |
| API-008 | GET | `/me` | auth fresh | — | `{user, settings}` | PROF-001 |
| API-009 | PATCH | `/me` | auth | `{display_name?, locale?, timezone?, avatar_attachment_id?}` — FR-PROF-006: non-null id ต้องเป็น attachment ที่มีอยู่, `uploader_id` = ตน, `kind=avatar`, status `ready` มิฉะนั้น `422 AVATAR_INVALID` (ไม่พบ/ไม่ใช่ของตนตอบเหมือนกัน); `null` = ลบรูป; เปลี่ยนจริงเท่านั้นจึง broadcast EVT-087 (ทุก workspace ที่ active) + EVT-086 | `{user}` พร้อม `avatar: {sm, md, animated\|null} \| null` | PROF-001, PROF-006 |
| API-010 | GET | `/me/workspaces` | auth | — | `{data:[{workspace, role, unread_rooms_count}]}` | WS-001 |
| API-070 | PUT | `/me/devices/{device_id}` | auth | `{push_token?, push_provider?, platform, app_version, device_name, locale}` | `{device}` | NOTI-001 |
| API-072 | PUT | `/me/notification-settings` | auth | `{dnd_start?, dnd_end?, dnd_days?, sound?, preview_in_push?, privacy_mode?}` | `{settings}` | NOTI-005/008/009 |
| API-073 | GET | `/me/notifications` | auth ws | `?cursor` | `{data:[notification]}` | NOTI-006 (P1) |
| API-074 | POST | `/me/focus` | auth ws | `{room_id|null}` | 204 | NOTI-002 |
| API-232 | GET | `/join/{token}` | public, rate-limited | — | `{workspace:{name}}` | AUTH-008 |
| API-233 | POST | `/join/{token}` | public, rate-limited | `{username, password, display_name, locale?, device?}` | เหมือน login (201) | AUTH-008 |
| API-234 | GET | `/app-config` | public, rate-limited | — | `{logo_url: string\|null}` | ADM-015 |
| API-235 | GET | `/branding/logo` | public, rate-limited | `?v=` | image bytes, 404 if unset | ADM-015 |
| API-236 | POST | `/me/verify-password` | auth + account.active (NOT password.fresh/workspace.context), `throttle:verify-password` 8/min per user+IP | `{password: string ≤256}` | 204; 422 `INVALID_PASSWORD`; 429 past limit. Hash check only — no token side effects, never logs the password | NOTI-009 (app lock) |
| API-237 | PUT | `/rooms/{roomId}/messages/{messageId}/reactions` | auth + account.active + password.fresh + workspace.context, member of room, `throttle:message-react` 120/min | `{emoji}` (one emoji, ≤32 chars) | 200 `{message_id, reactions:[{emoji,count}], my_reaction}`; 403 `ROOM_NOT_MEMBER`; 404; 410 `ROOM_EXPIRED`; 422 `REACTION_INVALID`/`REACTION_LIMIT`. Replaces the caller's previous emoji; no-op = no event | FR-MSG-012 |
| API-238 | DELETE | `/rooms/{roomId}/messages/{messageId}/reactions` | same as API-237 | — | 200 same shape (idempotent) | FR-MSG-012 |
| API-239 | GET | `/rooms/{roomId}/messages/{messageId}/reactions` | auth + workspace.context, member of room | — | 200 `{message_id, reactions:[{emoji,count,users:[{id,username,display_name,avatar_attachment_id,avatar}]}]}` (≤100 users/emoji by display name) | FR-MSG-012 |
| API-240 | GET | `/board/tickets/{id}/card` | auth + account.active + password.fresh + workspace.context (workspace from `X-Workspace-Id` ONLY), `throttle:board-card` 240/min per user | — | 200 `{data:{id, workspace_id, number, title, type, priority, due_at, version, updated_at, assignee:{id,display_name}\|null, lane:{id,name,color,is_done}}}` — **no** description/comments/history/attachments/labels/reporter; read-only (never initialises the board), `Cache-Control: no-store`; 404 when the ticket is not in the caller's workspace; 403 `WS_FORBIDDEN` for non-members (archived behaviour = `GET /board/tickets/{id}`, TC-KAN-018) | FR-KAN-007, FR-MSG-013 |
| API-241 | GET | `/link-preview?url=` | auth + account.active + password.fresh + workspace.context, `throttle:link-preview` 60/min per user + uncached-fetch budget 20/min/user & 300/min/workspace | `url` absolute http(s), ≤ 2048, no userinfo, port 80/443 | 200 `{data:{status:'ready', url, title, description, site_name, image_url\|null, image_expires_at\|null, fetched_at}}` \| 200 `{status:'none', url}` (also upstream failure, kill switch, token-looking URL) \| 202 `{status:'pending', url}` (fetch queued on queue `previews`); 422 `LINK_PREVIEW_INVALID`. Never leaks resolver/upstream detail | FR-MSG-013, DEC-100 |
| API-242 | POST | `/public-chat/rooms` | auth ws | `{title, password, expires_in_days?, locale?, with_meeting?}` | 201 `{room, url}` · 503 when `with_meeting` and calls off | FR-PCHAT-040 |
| API-243 | POST | `/public-chat/rooms/{id}/password` | auth ws | `{password}` | 200 · revokes all guests · 404 if not a group room | FR-PCHAT-041 |
| API-244 | GET | `/public-chat/rooms/{id}/link` | auth ws | — | 200 `{url}` · 404 if not a group room | FR-PCHAT-040 |
| API-245 | POST | `/public-chat/rooms/{id}/meeting/join` | auth ws | `{participant_token?}` | 200 MeetingJoin as the member · 404 no meeting | FR-PCHAT-042 |
| API-246 | POST | `/public-chat/rooms/{id}/meeting/leave` | auth ws | `{participant_token}` | 200 | FR-PCHAT-042 |

### 8.2 Workspace
| ID | Method | Path | Guard | Body / Query | Response | FR |
|---|---|---|---|---|---|---|
| API-011 | GET | `/members` | auth ws | `?q&cursor&limit&room_id` | `{data:[member]}`; with `room_id` (caller must be an active member, else 403 `ROOM_NOT_MEMBER`; unknown/foreign room 404) every row also carries `in_room: bool` (DEC-096) | WS-005 |
| API-012 | GET | `/workspace` | auth ws | — | `{workspace, my_role, stats}` | WS-004 |
| API-013 | PATCH | `/workspace` | ws admin / system admin | `{name?, avatar_attachment_id?}` — FR-WS-004/DEC-093: `name` 1–100 (trim, slug คงเดิม); `avatar_attachment_id` ต้องเป็น attachment ของตน `kind=avatar` `ready` (`422 AVATAR_INVALID`) หรือ `null` ลบรูป; ไม่ใช่ admin → `403 WS_FORBIDDEN`; ไม่เปลี่ยนจริง → 200 โดยไม่มี event/audit | `{data:{workspace:{id,slug,name,status,avatar_attachment_id,avatar}}}` | WS-004 |
| API-014 | PATCH | `/members/{user_id}` | ws admin | `{role}` | `{member}` | WS-004 |
| API-015 | DELETE | `/members/{user_id}` | ws admin | — | 204 | WS-004 |
| API-230 | POST | `/workspace-invites` | ws admin | — | `{id, token, join_url, expires_at}` | WS-006 |
| API-231 | DELETE | `/workspace-invites/{id}` | ws admin | — | 204 | WS-006 |
| API-050 | GET | `/sync` | auth ws | `?since=<iso>` | `{rooms_changed:[room_summary], rooms_removed:[id], members_changed:[member], server_time}` | MSG-009 |

### 8.3 Rooms
| ID | Method | Path | Guard | Body / Query | Response | FR |
|---|---|---|---|---|---|---|
| API-020 | POST | `/rooms` | auth ws | `{type:'dm', user_id}` หรือ `{type:'group', name, description?, member_ids[]}` · เพิ่ม `{secret?: true, expiry_days?: 1..30}` (ต้องมาคู่กัน — FR-ROOM-012) | 200/201 `{room}` | ROOM-001/002/012 |
| API-021 | GET | `/rooms` | auth ws | `?cursor&limit&filter=all,unread,hidden` | `{data:[room_summary]}` | ROOM-003 |
| API-030 | GET | `/rooms/{id}` | member | — | `{room, my_membership}` | ROOM-011 |
| API-022 | PATCH | `/rooms/{id}` | 🔒 | `{name?, description?, avatar_attachment_id?, settings?}` — `avatar_attachment_id` (FR-PROF-008): เปลี่ยนจริงตามสิทธิ์เดียวกับชื่อ — สมาชิกทุกคน เว้นแต่ `who_can_edit_info=admins` ต้องเป็น room owner/admin (`403 ROOM_FORBIDDEN`) (DEC-092) และเป็น upload `kind=avatar` `ready` ของผู้เรียก (`422 AVATAR_INVALID`); `null` = ลบรูป | `{room}` พร้อม `avatar {sm, md, animated\|null} \| null` | ROOM-007, PROF-008 |
| API-027 | DELETE | `/rooms/{id}` | owner/ws admin | — | 204 | ROOM-008 |
| API-031 | GET | `/rooms/{id}/members` | member | `?cursor` | `{data:[room_member]}` | ROOM-011 |
| API-023 | POST | `/rooms/{id}/members` | 🔒 | `{user_ids[]}` | `{added:[...], already:[...]}` | ROOM-004 |
| API-024 | DELETE | `/rooms/{id}/members/{user_id}` | admin/owner | — | 204 | ROOM-004 |
| API-026 | PATCH | `/rooms/{id}/members/{user_id}` | admin/owner | `{role}` | `{room_member}` | ROOM-006 |
| API-025 | POST | `/rooms/{id}/leave` | member | — | 204 | ROOM-005 |
| API-028 | POST | `/rooms/{id}/hide` · `/unhide` | member | — | 204 | ROOM-009 |
| API-029 | POST | `/rooms/{id}/pin` · `/unpin` | member | — | 204 | ROOM-010 |
| API-071 | PUT | `/rooms/{id}/notifications` | member | `{mode, muted_until?}` | `{settings}` | NOTI-005 |
| API-045 | POST | `/rooms/{id}/read` | member | `{seq}` | `{last_read_seq, unread_count}` | READ-001 |
| API-046 | GET | `/rooms/{id}/read-status` | member | `?seq` | `{read_by:[{user_id, read_at}], count}` | READ-002 |

### 8.4 Messages
| ID | Method | Path | Guard | Body / Query | Response | FR |
|---|---|---|---|---|---|---|
| API-040 | POST | `/rooms/{id}/messages` | member | `{client_message_id, body?, attachment_ids?[], reply_to_message_id?}` | 200/201 `{message}` | MSG-001/002 |
| API-041 | GET | `/rooms/{id}/messages` | member | `?before_seq&after_seq&around_seq&limit` | `{data:[message], meta:{has_more_before, has_more_after}}` | MSG-003 |
| API-042 | PATCH | `/messages/{id}` | sender | `{body}` | `{message}` | MSG-005 |
| API-043 | DELETE | `/messages/{id}` | sender/moderator | — | 204 | MSG-006 |
| API-044 | GET | `/me/mentions` | auth ws | `?cursor` | `{data:[message]}` | MSG-008 |
| API-047 | POST | `/messages/forward` | member of source + every target | `{client_forward_id, source_room_id, message_ids[], room_ids[]}` | 201 (200 if pure replay) `{results:[{room_id, messages:[message]}], failed_room_ids:[]}` | MSG-011 |
| API-260 | POST | `/rooms/{roomId}/messages/{messageId}/translate` | member + AiGate (consent/allowlist) | `{target_language}` | `{data:{message_id, target_language, translated_text, source_version}}`; 422 TR_LANGUAGE_UNSUPPORTED / TR_NOT_TRANSLATABLE / AI_MESSAGE_TOO_LONG, 429 AI_QUOTA_EXCEEDED / TR_IN_PROGRESS, 503 AI_PROVIDER_ERROR, 504 AI_PROVIDER_TIMEOUT | TR-001..004 |

### 8.5 Uploads
| ID | Method | Path | Guard | Body / Query | Response | FR |
|---|---|---|---|---|---|---|
| API-060 | POST | `/uploads` | auth ws | `{kind, filename, mime_type, size_bytes, sha256?}` | 201 `{attachment_id, put_url, headers, expires_at}` | MEDIA-001 |
| API-061 | POST | `/uploads/{id}/complete` | uploader | — | `{attachment}` (status uploaded/processing) | MEDIA-001 |
| API-062 | GET | `/attachments/{id}` | member of a room containing it, or uploader | — | `{attachment}` (fresh signed URLs) | MEDIA-004 |

### 8.6 Search
| ID | Method | Path | Guard | Body / Query | Response | FR |
|---|---|---|---|---|---|---|
| API-080 | GET | `/search/messages` | auth ws | `?q&room_id&sender_id&from&to&type&cursor` | `{data:[{message, room, highlight}]}` | SRCH-001 |
| API-081 | GET | `/search/files` | auth ws | `?q&kind&room_id&cursor` | `{data:[{attachment, message, room}]}` | SRCH-002 |

### 8.7 Realtime auth & health
| ID | Method | Path | หมายเหตุ |
|---|---|---|---|
| API-090 | POST | `/broadcasting/auth` | Laravel Echo standard; body `{socket_id, channel_name}` |
| API-091 | GET | `/health` | `{status, checks:{db, redis, storage, reverb, queue_lag_seconds}}` public แต่ไม่เปิดรายละเอียดถ้าไม่ผ่าน internal IP |

### 8.8 Resource Shapes (สรุป — รายละเอียดใน openapi.yaml)
```jsonc
// user (public)
{ "id": "01J...", "username": "tony", "display_name": "Tony", "avatar": {"sm": "https://…"}|null,
  "status": "active", "presence": "online"|"offline"|null, "last_seen_at": "…"|null }

// room_summary
{ "id": "…", "type": "group", "name": "Platform", "avatar": {...}|null, "member_count": 12,
  "other_user": user|null, "last_message": message_preview|null, "last_seq": 1200,
  "unread_count": 3, "my_role": "member", "notification": {"mode":"all","muted_until":null},
  "hidden": false, "pinned_at": null, "updated_at": "…",
  // FR-ROOM-012 — ห้องลับเท่านั้นที่ is_secret=true (room detail ส่งสองฟิลด์นี้เหมือนกัน)
  "is_secret": false, "secret_expires_at": null|"…" }

// message
{ "id": "…", "room_id": "…", "seq": 1200, "type": "text", "sender": user|null,
  "body": "hello", "attachments": [attachment], "reply_to": {"id","seq","sender","snippet","type"}|null,
  "system_event": null, "mentions": ["user_id"], "edited_at": null, "edit_count": 0,
  "deleted_at": null, "delete_reason": null, "created_at": "…", "client_message_id": "uuid" }

// attachment
{ "id": "…", "kind": "image", "status": "ready", "original_name": "a.jpg", "mime_type": "image/jpeg",
  "size_bytes": 12345, "width": 4000, "height": 3000, "duration_ms": null,
  "urls": { "original": "https://…(signed)", "thumb_sm": "…", "thumb_md": "…", "poster": null },
  "urls_expire_at": "…", "metadata": {"playable_web": true} }
```

### 8.9 AI Assistant
`[ai]` = ต้องผ่าน `ai.enabled`, provider default มี, ws ใน allowed list, `ai_consented_at` ไม่ null (ยกเว้น API-100/109)

| ID | Method | Path | Guard | Body / Query | Response | FR |
|---|---|---|---|---|---|---|
| API-100 | GET | `/ai/status` | auth ws | — | `{enabled, configured, allowed_in_workspace, provider:{name, model, window_size}, limits:{daily_messages, max_message_chars}, usage_today:{messages, tokens}, memory_enabled, consented}` | AI-001 |
| API-109 | POST | `/ai/consent` | auth | — | 204 (set `ai_consented_at`) | AI-007/013 |
| API-101 | GET | `/ai/conversations` | auth ws ai | `?cursor&limit=30&archived=false` | `{data:{conversations,next_cursor}}` (DEC-039) | AI-001 |
| API-102 | POST | `/ai/conversations` | auth ws ai | `{title?}` | 201 `{conversation}` | AI-002 |
| API-103 | GET | `/ai/conversations/{id}` | owner | — | `{conversation}` (รวม summary_up_to_seq, ไม่รวม summary text) | AI-002 |
| API-104 | PATCH | `/ai/conversations/{id}` | owner | `{title?, archived?}` | `{conversation}` | AI-002/008 |
| API-105 | DELETE | `/ai/conversations/{id}` | owner | — | 204 | AI-002 |
| API-106 | GET | `/ai/conversations/{id}/messages` | owner | `?before_seq&limit=50` | `{data:{messages,has_more_before,oldest_seq,summary_up_to_seq}}` (DEC-039; ซ่อน superseded ยกเว้น `?include_superseded=1`) | AI-003 |
| API-107 | POST | `/ai/conversations/{id}/messages` | owner ai | `{client_message_id, content}` | 202 `{user_message, assistant_message}` | AI-003 |
| API-108 | POST | `/ai/messages/{id}/cancel` | owner | — | `{message}` | AI-004 |
| API-117 | GET | `/ai/messages/{id}` | owner | — | `{message, partial_content?, last_index?}` (ขณะ streaming อ่านจาก Redis) | AI-003 |
| API-110 | GET | `/ai/memories` | auth | `?category` | `{data:[memory]}` | AI-007 |
| API-111 | DELETE | `/ai/memories/{id}` | owner | — | 204 | AI-007 |
| API-112 | POST | `/ai/memories/clear` | auth | — | 204 | AI-007 |
| API-113 | POST | `/ai/memories` | auth ai | `{content, category}` | 201 `{memory}` | AI-007 (P1) |
| API-114 | POST | `/ai/messages/{id}/regenerate` | owner ai | — | 202 `{assistant_message}` | AI-009 (P1) |
| API-115 | PATCH | `/ai/messages/{id}` | owner ai | `{content}` (user msg ล่าสุด) | 202 `{user_message, assistant_message}` | AI-009 (P1) |
| API-116 | GET | `/ai/search` | auth ai | `?q&cursor` | `{data:[{message, conversation}]}` | AI-020 (P1) |
| API-118 | POST | `/ai/conversations/{id}/focus` | owner | `{focused: bool}` | 204 (Redis TTL 30s สำหรับ push suppression) | AI-003 |
| API-119 | POST | `/ai/messages/{id}/share` | owner ws | `{room_id}` | 201 `{message}` (room message) | AI-015 (P1) |
| API-120 | GET | `/setup/status` | public* | — | `{completed, requirements, defaults}` | SETUP (P0) |
| API-121 | POST | `/setup/test-database` | public* | `{host, port, database, username, password}` | `{ok, server_version?}` | SETUP-003 (P0) |
| API-122 | POST | `/setup/test-redis` | public* | `{host, port, password?}` | `{ok}` | SETUP-003 (P0) |
| API-123 | POST | `/setup/install` | public* | `{database, redis, mail, admin, workspace, room_name}` | 201 `{ok, admin_username, workspace_slug, redirect}` | SETUP-004/005 (P0) |

\* public เฉพาะก่อนติดตั้งเสร็จ (throttle `setup` 10/min, `setup-install` 3/min) — หลัง marker วางแล้วตอบ 403 `SETUP_ALREADY_COMPLETED` (FR-SETUP-006)

```jsonc
// ai_conversation_summary
{ "id": "…", "title": "แผน deploy Reverb", "title_source": "auto", "message_count": 14,
  "last_message_at": "…", "archived_at": null, "generating": false }

// ai_message
{ "id": "…", "conversation_id": "…", "seq": 7, "role": "assistant", "status": "completed",
  "content": "…markdown…", "model": "glm-5.2", "finish_reason": "stop",
  "tokens": {"prompt": 3120, "completion": 410, "source": "provider"},
  "error_code": null, "parent_message_id": "…", "client_message_id": null,
  "created_at": "…", "completed_at": "…" }
```

---

### 8.10 Public Chat (FR-PCHAT — §5.18)

`[hmac]` = ลงลายมือชื่อตาม FR-PCHAT-031 (`X-PChat-Key` / `-Timestamp` / `-Nonce` / `-Signature`) ไม่มี bearer ไม่มี session · `[code]` = ไม่ต้อง login, `{code}` ในพาธคือ credential (route constraint `[a-f0-9]{64}`, ทุก response มี `Cache-Control: no-store` — API-215 ตั้งแค่ header นี้ตัวเดียว ส่วน `Referrer-Policy: no-referrer` ที่ controller ตั้งไว้ถูก middleware `SecurityHeaders` (prepend จึงทำงานชั้นนอกสุด) เขียนทับด้วย `strict-origin-when-cross-origin` — ตัวบังคับ `no-referrer` จริงคือ nginx ที่ edge บน `/support/` และ `/api/v1/public-chat/`) · ทุก error ใช้ envelope §7

**Envelope — ต่างจาก §7 success envelope และนี่คือของจริงที่ code คืน.** ไม่มี endpoint ใดใน §8.10 ห่อด้วย `{data}`/`{meta}` เลย ทุก response เป็น object ระดับบนสุดที่มีคีย์ตรง ๆ (`room`, `rooms`, `message`, `messages`, `summary`, `attachment`, `auth`, `ok`) ตามที่ระบุในคอลัมน์ Response ของแต่ละแถว — client ที่ generate จาก `openapi.yaml` ต้องอ่านคีย์เหล่านี้โดยตรง

**ย่อชื่อ payload (นิยามครั้งเดียว ใช้ทั้งสามตาราง):**
- `partner_room` = `{id, code, status, customer_name, provider_name, external_ref, locale, assigned_display_name, created_at, last_message_at, closed_at, expires_at}` — คีย์ครบทุกตัวเสมอ (ค่าที่ไม่มีคือ `null`); `code` อยู่ **ข้างใน** `room` ไม่เคยเป็นคีย์ระดับบนสุด; `status` เป็นค่าดิบรวม `problem` (partner เป็นเจ้าของ ticket — visitor ไม่เห็น); `message_count` **มีเฉพาะ API-201**
- `visitor_room` = `{id, customer_name, provider_name, status_public, locale, created_at, expires_at, last_seq}` — **ไม่มี `code`** (visitor ถือมันอยู่ใน URL แล้ว serializer จงใจไม่ส่งคืน) และ **มี `id`** เพราะหน้าเว็บต้องใช้ room ULID subscribe `private-public-chat.{id}`
- `staff_room` = `{id, customer_name, provider_name, external_ref, status, status_public, locale, assigned_to:{id,username,display_name}\|null, claimed_at, first_response_at, needs_reply, last_seq, last_visitor_seq, last_agent_seq, my_last_read_seq, unread_count, last_message_at, created_at, expires_at, closed_at, meta}` — **ไม่มี `workspace_id`** และ **ไม่มี `code`** (code คือ credential ของ visitor, agent ไม่มีเหตุต้องถือ); `my_last_read_seq`/`unread_count` มีค่าจริงเฉพาะ API-220/221 ส่วน API-223/224 serialize โดยไม่ใส่ pointer จึงคิดจาก 0
- `visitor_message` = `{id, seq, sender_kind, display_name, type, body, system_event, system_meta, reply_to:{id,seq,snippet}\|null, attachments[], deleted, created_at}` — ฟิลด์ชื่อ `display_name` (ไม่ใช่ `external_display_name`), มี `deleted` แบบ boolean และ **ไม่มี `deleted_at`**; `system_meta` ของแถว `claimed`/`reassigned` เป็น **array ว่าง `[]` ไม่ใช่ `{}`** (PHP `json_encode([])`) และแถว `status_changed` ที่ทั้งสองฝั่ง project ไม่ได้ก็เป็น `[]` เช่นกัน — client ที่ strict ต้องรับ `[]` ได้; แถวที่ถูกลบคืนเป็น tombstone (`body`/`display_name`/`system_event`/`system_meta`/`reply_to` = null, `attachments` = [])
- `staff_message` = `{id, room_id, seq, sender_kind, sender:{id,username,display_name}\|null, external_display_name, visitor_display_name, type, body, system_event, system_meta (ดิบ), reply_to:{id,seq,sender_kind,snippet}\|null, attachments[], client_message_id, deleted, deleted_at, deleted_by, created_at}` — **ไม่มี `reply_to_message_id`** ใน response (parent ถูก expand เป็น `reply_to`)
- `upload_ticket` = `{attachment:{id,status}}` **บวกอย่างใดอย่างหนึ่ง** `upload_url` หรือ `multipart:{upload_id,part_size,part_urls}` — `attachment` มีแค่ id กับ status ไม่ใช่ attachment เต็มก้อน และตัวที่เป็น null ถูกตัดทิ้งไม่ได้ส่งมาเป็น null
- `system_event` มีสี่ค่าเท่านั้น: `claimed`, `reassigned`, `status_changed`, `closed_by_customer` (rotate-link **ไม่** เขียน system row)

**Feature gate (DEC-067) ไม่สม่ำเสมอ และต้องดูเป็นราย endpoint.** เขียน → 503 `PCHAT_DISABLED` + `Retry-After: 60`; อ่านและข้อมูลเดิมยังอยู่. มี gate: API-200, 202, 203, 212, 213, 214, 216, 223, 224, 225, 226 และ typing ฝั่ง agent · **ไม่มี** gate: API-201, 210, 211, 215, 220, 221, 222, 227, 228 — โดยเฉพาะ **API-201 ตอบ 200 ตามปกติแม้ปิดฟีเจอร์** เพราะ partner ที่ poll สถานะ ticket ต้องไม่พังเพราะแอดมินกดหยุดรับห้องใหม่. บน Tier 1 และ Tier 3 gate ถูกเรียก **ก่อน** validation ดังนั้น body ผิดรูปขณะปิดฟีเจอร์ได้ 503 ไม่ใช่ 422

**404 มีสองแบบ และ client ที่ branch ด้วย `error.code` ต้องรู้.** request ที่ไม่เคยถึง controller — `{code}` ที่ไม่ใช่ 64 hex ตัวเล็ก, ค่า 64 hex ในพาธ partner ที่ต้องการ ULID, หรือ ULID ในพาธ visitor ที่ต้องการ code — ถูก route constraint ปัดตกและ render เป็น `NOT_FOUND` ทั่วไป · `PCHAT_ROOM_NOT_FOUND` เกิดจาก controller ที่ทำงานแล้วหาแถวไม่เจอเท่านั้น (รวมห้องของ workspace อื่น, code ที่ถูก rotate ทิ้ง และ `channel_name` ที่ถูกปฏิเสธใน API-215)

**429 / request id.** ทุก endpoint ในหมวดนี้เมื่อชน limiter จะ render เป็น `RATE_LIMITED` พร้อม `details.retry_after_seconds` และ header `Retry-After` · `error.request_id` ถูกส่งเป็น header `X-Request-Id` ของทุก response ทั้งสำเร็จและล้มเหลว

**Tier 1 — partner (server→server, อ้างห้องด้วย ULID ไม่ใช่ code)**

`X-PChat-Nonce` ไม่ได้แค่ "ไม่ซ้ำ": ต้องตรง `\A[A-Za-z0-9_-]{16,64}\z` พอดี — ผิด charset หรือผิดความยาว = **401 `API_KEY_INVALID`** (ไม่มี error code เฉพาะของ nonce สำหรับรูปแบบผิด) ส่วน nonce รูปแบบถูกที่ถูกใช้ซ้ำภายใน 600 s = 409 `API_NONCE_REPLAYED` และเช็คนี้ทำงาน **หลัง** ตรวจลายเซ็นเสมอ · `X-PChat-Timestamp` ที่ไม่ใช่จำนวนเต็มล้วนก็เป็น 401 `API_KEY_INVALID` เช่นกัน มีเพียงค่าที่รูปแบบถูกแต่เกิน ±300 s เท่านั้นที่เป็น `API_TIMESTAMP_SKEW` · ห้องที่ถูก soft-delete ตอบ 410 `PCHAT_LINK_EXPIRED` บน API-201/202/203 เพื่อให้ partner รู้ว่าบทสนทนาจบแล้ว ไม่ใช่ว่า id ผิด

| ID | Method | Path | Guard | Body / Query | Response | FR |
|---|---|---|---|---|---|---|
| API-200 | POST | `/partner/public-chat/rooms` | hmac | `{customer_name*, provider_name*, external_ref?, locale?:'th'\|'en', meta?}` — `locale` รับเฉพาะ `th`/`en`, ไม่ส่งหรือ null = `th`, ค่าอื่น = 422 ไม่ใช่ fallback เงียบ ๆ · `meta` cap 8192 ไบต์วัดจากผลลัพธ์ `json_encode` ซึ่ง escape non-ASCII เป็น `\uXXXX` ภาษาไทยจึงกินราว 6 ไบต์/ตัวอักษร (≈1,300 ตัวอักษร ไม่ใช่ 8,192) | 201 `{room: partner_room, url}` · 200 เนื้อหาเดียวกันเมื่อ `external_ref` ซ้ำ (idempotent replay ไม่ใช่ error) — **ไม่มี `code` ระดับบนสุด**, `url` = `<APP_URL>/support/<room.code>` · 401 · 409 `API_NONCE_REPLAYED` · 422 · 429 (`pchat-create` 60/min ต่อ `X-PChat-Key`) · 503 (gate ทำงานก่อน validation) | PCHAT-030 |
| API-201 | GET | `/partner/public-chat/rooms/{id}` | hmac | — | 200 `{room: partner_room + message_count}` — ไม่มีเนื้อหาข้อความ, **เป็น endpoint เดียวของ Tier 1 ที่ไม่มี feature gate จึงตอบแม้ปิดฟีเจอร์** และเป็นที่เดียวที่มี `message_count` · 404 `PCHAT_ROOM_NOT_FOUND` · 410 · 429 (`pchat-partner` 120/min) | PCHAT-030 |
| API-202 | POST | `/partner/public-chat/rooms/{id}/close` | hmac | — | 200 `{room: partner_room}` — คืน room เต็มก้อน ไม่ใช่ `{status, closed_at}` และ **ไม่มี** `message_count` · 409 `PCHAT_ROOM_CLOSED` · 404 · 410 · 503 | PCHAT-012/030 |
| API-203 | POST | `/partner/public-chat/rooms/{id}/rotate-link` | hmac | — | 200 `{room: partner_room, url}` — **code ใหม่อยู่ใน `room.code`** ไม่ใช่คีย์ระดับบนสุด, `expires_at` ถูกต่ออายุด้วย; code เดิม 404 ทันทีทุก route; บทสนทนา/การมอบหมาย/ข้อความไม่เปลี่ยน · 409 `PCHAT_ROOM_CLOSED` เมื่อห้องปิดแล้ว · 404 · 410 · 503 | PCHAT-012/030 |

**Tier 2 — visitor (ไม่ต้อง login; bearer ของ member ทำให้ "เขียน" ถูกปฏิเสธ ไม่ใช่กลายเป็น visitor)**

bearer ที่ใช้ไม่ได้/หมดอายุ = 401 `AUTH_TOKEN_INVALID` ทุก route รวม read · `viewer` ไม่ตรวจ membership เลย — "login อยู่" คือเงื่อนไขตัดสิทธิ์เขียนโดยตัวมันเอง

| ID | Method | Path | Guard | Body / Query | Response | FR |
|---|---|---|---|---|---|---|
| API-210 | GET | `/public-chat/{code}` | code | — | 200 `{room: visitor_room, viewer:null\|{kind:'member',display_name}, feature_enabled, can_send, closed_reason:null\|'done'\|'disabled'}` — ห้าคีย์ระดับบนสุด, `room` **ไม่มี `code`** แต่ **มี `id`, `expires_at`, `last_seq`** · 401 · 410 · 404 | PCHAT-007/012/013/034 |
| API-211 | GET | `/public-chat/{code}/messages` | code | `?after_seq&limit(≤100, default 100)` | 200 `{messages:[visitor_message], last_seq}` — แถว `status_changed` ที่ projection ไม่ขยับถูกตัดทิ้งทั้งแถว (DEC-074) ลำดับ seq ที่ visitor เห็นจึงมีช่องว่างถาวรได้ ให้เลื่อน cursor จาก seq สูงสุดที่ **ได้รับ** ห้ามเทียบกับ `last_seq` · 401 · 410 · 422 | PCHAT-007/016 |
| API-212 | POST | `/public-chat/{code}/messages` | code | `{client_message_id* (uuid), body?, reply_to_message_id? (ULID — รับจริง), attachment_ids?[≤10]}` | 201 `{message: visitor_message}` · 200 เมื่อ replay · 409 · 503 · 403 `PCHAT_SIGNED_IN` · 422 (`VALIDATION_FAILED` หรือ `MSG_EMPTY`/`MSG_TOO_LONG`/`MSG_REPLY_INVALID`/`MSG_ATTACHMENT_INVALID`) · 429 (`pchat-visitor-write` 20/min ต่อ code) | PCHAT-011/013 |
| API-213 | POST | `/public-chat/{code}/uploads` | code | `{kind:'image'\|'video'\|'file', filename, mime_type, size_bytes, sha256?}` | 201 `upload_ticket` (`uploader_id` NULL, `public_chat_room_id` = ห้อง) · 422 เมื่อ `kind='avatar'` · 422 `MEDIA_MIME_MISMATCH` เมื่อ `mime_type` เป็น browser-executable (รวม svg/xml — DEC-072) และซ้ำอีกครั้งบน mime ที่ sniff ได้ตอน API-214 · 429 (`pchat-visitor-upload` 10/min) | PCHAT-020 |
| API-214 | POST | `/public-chat/{code}/uploads/{attachment_id}/complete` | code | `{parts?:[{part_number,etag}]}` | 200 `{attachment:{id,status}}` — **แค่ id กับ status ไม่ใช่ attachment เต็มก้อน** · 422 `MSG_ATTACHMENT_INVALID` เมื่อ attachment ไม่ใช่ของห้องนี้ · 410 | PCHAT-020 |
| API-215 | POST | `/public-chat/{code}/broadcasting/auth` | code | `{socket_id, channel_name}` | 200 `{auth}` — payload ดิบของ broadcaster ระดับบนสุด ไม่ห่อ `data` · **404 `PCHAT_ROOM_NOT_FOUND` (ไม่ใช่ 403)** ถ้า `channel_name` ≠ `private-public-chat.{room.id}` เทียบสตริงตรง ๆ ห้าม prefix/regex — รวมถึง channel ของห้องอื่นและ `private-public-chat-staff.{room.id}` ของตัวเอง · 422 เมื่อ `socket_id` ไม่ใช่ `<digits>.<digits>` · 410 · ไม่มี feature gate | PCHAT-016 |
| API-216 | POST | `/public-chat/{code}/typing` | code | — (body ถูกมองข้ามทั้งก้อน ไม่มีฟิลด์ `typing` ไม่ validate อะไรเลย) | **202 `{ok:true}` ไม่ใช่ 204** · 403 · 409 · 410 · 503 | PCHAT-016 |
| API-217 | POST | `/public-chat/{code}/join` | code | `{password, display_name}` | 201 `{guest:{id,display_name}, guest_token}` · 403 `PCHAT_PASSWORD_INVALID` / `PCHAT_SIGNED_IN` · 429 (`pchat-visitor-join`) | FR-PCHAT-041 |
| API-218 | POST | `/public-chat/{code}/meeting/join` | code + `X-PChat-Guest` | `{participant_token?}` | 200 MeetingJoin (no meeting code) · 401 `PCHAT_GUEST_REQUIRED` · 404 no meeting · 409 full | FR-PCHAT-042 |
| API-219 | POST | `/public-chat/{code}/meeting/leave` | code | `{participant_token}` | 200 `{}` | FR-PCHAT-042 |

**Tier 3 — support agent (auth + `X-Workspace-Id` + active member เดิม; ไม่มี role ระดับห้อง)**

| ID | Method | Path | Guard | Body / Query | Response | FR |
|---|---|---|---|---|---|---|
| API-220 | GET | `/public-chat/rooms` | auth ws | `?status(csv)&assigned=ULID\|me\|none\|all&q&needs_reply&cursor&limit(≤100, default 30)` | 200 `{rooms:[staff_room], next_cursor:string\|null}` — **ไม่ใช่ `{data, meta}`**, ไม่มี object `meta` · เรียง problem → needs_reply → `last_message_at` desc nulls last, id desc · `cursor` เป็น opaque (v1 = offset) | PCHAT-004/005/010 |
| API-221 | GET | `/public-chat/rooms/{id}` | auth ws | — | 200 `{room: staff_room}` (รวม `meta`, `external_ref`, `my_last_read_seq`, `unread_count`; ไม่มี `workspace_id`, ไม่มี `code`) · 404 ถ้าเป็นของ ws อื่น | PCHAT-004/010 |
| API-222 | GET | `/public-chat/rooms/{id}/messages` | auth ws | `?before_seq&after_seq&limit(≤100, default 50)` | 200 `{messages:[staff_message], last_seq}` — **ไม่มี `meta` และไม่มี `has_more_before`/`has_more_after`** ให้เทียบช่วง seq ที่ได้กับ `last_seq` เอง; `after_seq` ชนะ `before_seq` เมื่อส่งมาทั้งคู่ และผลลัพธ์เรียง seq ขึ้นเสมอทั้งสองสาขา | PCHAT-002 |
| API-223 | POST | `/public-chat/rooms/{id}/messages` | auth ws | `{client_message_id* (uuid), body?, attachment_ids?[≤10], reply_to_message_id?}` | 201/200 `{message: staff_message, room: staff_room}` — **คืน `room` มาด้วย** เพื่อให้เห็นผล auto-claim โดยไม่ต้อง refetch · 409 · 422 (`MSG_*`) · 429 (`pchat-agent-write` 60/min ต่อ user) · 503 | PCHAT-009 |
| API-224 | PATCH | `/public-chat/rooms/{id}` | auth ws | `{status?, assigned_to?:ULID\|null}` — การมีอยู่ของ **คีย์** คือสิ่งที่สั่งเปลี่ยน, `{"assigned_to":null}` = ถอนผู้รับผิดชอบอย่างชัดแจ้ง | 200 `{room: staff_room}` · 422 `PCHAT_INVALID_TRANSITION` เฉพาะกฎ "ห้ามอยู่สถานะอื่นนอกจาก `new` โดยไม่มีผู้รับผิดชอบ" ส่วน `status` นอก enum และ assignee ที่ไม่ใช่ active member = `VALIDATION_FAILED` · 503 (ก่อน validation) · EVT-081 ฝั่ง staff เสมอ ส่วนฝั่ง visitor ส่งเฉพาะเมื่อ projection ขยับจริง (DEC-074) | PCHAT-009 |
| API-225 | POST | `/public-chat/rooms/{id}/uploads` | auth ws | `{kind, filename, mime_type, size_bytes, sha256?}` | 201 `upload_ticket` (`uploader_id` = agent **และ** `public_chat_room_id` = ห้อง) · deny list เดียวกับ API-213: ticket ของ public chat ปฏิเสธ browser-executable รวม svg/xml (DEC-072) · 503 | PCHAT-020 |
| API-226 | DELETE | `/public-chat/messages/{id}` | auth ws | — | **200 `{message: staff_message}` ไม่ใช่ 204** — คืน tombstone (`deleted:true`, `body:null`, `attachments:[]`) เพราะแถวยังอยู่ในทุก query result; ลบซ้ำเป็น no-op ที่ยังตอบ 200 · soft delete, audit `public_chat.message_deleted`, EVT-083 · 404 `PCHAT_ROOM_NOT_FOUND` · 503 | PCHAT-002 |
| API-227 | GET | `/public-chat/summary` | auth ws | — | 200 `{summary:{new, in_progress, problem, done, mine, needs_reply}, feature_enabled}` — **หกตัวนับ ไม่ใช่สี่ และห่ออยู่ใต้ `summary`** · ไม่มี feature gate | PCHAT-003/005 |
| API-228 | POST | `/public-chat/rooms/{id}/read` | auth ws | `{seq}` | 200 `{room_id, last_read_seq, unread_count}` — **มี `room_id` ด้วย** · monotonic ระดับฐานข้อมูล (upsert `GREATEST`) seq ต่ำกว่าเดิมเป็น no-op และค่าที่คืนคือ pointer ที่มีผลจริง · **ไม่มี feature gate** จึงใช้ได้แม้ปิดฟีเจอร์ | PCHAT-010 |
| (EVT-085) | POST | `/public-chat/rooms/{id}/typing` | auth ws | — (body ถูกมองข้ามทั้งก้อน) | **202 `{ok:true}`** · route ที่ ship จริงแต่หายไปจากเอกสารฉบับก่อน · ส่งทั้ง frame ฝั่ง visitor (`sender_kind` อย่างเดียว) และฝั่ง staff (`sender_kind` + ตัวตน agent) · 429 (`pchat-agent-typing` 60/min แยก budget จากการส่งข้อความ) · 503 | PCHAT-016 |

---

### 8.11 Room Export (FR-REXT — §5.19)

`[export]` = `Authorization: Bearer rex_<64 hex>` — token ต่อห้องที่ `VerifyRoomExportToken` ตรวจเอง (alias `export.token`, not-a-guard เดียวกับ `[hmac]`: ไม่มี session, ไม่มี `X-Workspace-Id`, workspace ถูก establish จากแถว token) · ทุก error ใช้ envelope §7 (`error.code` = `REXT_*`) · success ใช้ envelope §7 ปกติ `{data}` — ต่างจาก §8.10 ที่ไม่ห่อ

**Machine tier — ผู้ถือ token (summarizer integrations)**

| ID | Method | Path | Guard | Body / Query | Response | FR |
|---|---|---|---|---|---|---|
| API-247 | GET | `/export/rooms/{room}/messages` | export token | `?after_seq&before_seq&limit(≤100, default 50)` — cursor semantics = API-041 แบบไม่มี `around_seq` | 200 `{room:{id,name,type,last_seq}, messages:[member serializer shape — **ไม่มี `reactions`/`my_reaction`** (no viewer), sender identity ครบ, tombstone คง seq, system row มี `system_event`], has_more_before, has_more_after}` — `after_seq` ชนะเมื่อส่งมาทั้งคู่ · 401 `REXT_TOKEN_INVALID` / `REXT_TOKEN_EXPIRED` (`details.expires_at`) · 403 `REXT_ROOM_MISMATCH` · 404 (ห้องไม่รู้จัก/soft-deleted/ของ ws อื่น — ผ่าน scope ของ token ไม่มี oracle) · 410 `ROOM_EXPIRED` (ห้องลับหมดอายุ — เช็คก่อน mismatch) · 429 (`export-read` 120/min ต่อ sha1(bearer)) · audit `room_export.messages_read` ทุก 200 (fail ไม่เขียน) | REXT-003/004/005 |

**Member tier — คนออก/ดู/เพิกถอน token ของห้อง (auth + `X-Workspace-Id`)**

| ID | Method | Path | Guard | Body / Query | Response | FR |
|---|---|---|---|---|---|---|
| API-248 | GET | `/rooms/{room}/export-tokens` | auth ws | — | 200 `{tokens:[{id, room_id, name, token_last4, created_by, expires_at?, last_used_at?, revoked_at?, created_at}]}` — **masked ทั้งหมด** (ไม่มี plaintext key บนแถวใด), revoked รวมอยู่, ล่าสุดขึ้นก่อน (`created_at` + ULID tiebreak) cap 100 · 403 `ROOM_FORBIDDEN` ถ้าไม่ใช่ room admin+ / ws admin+ · 404 ห้องไม่รู้จัก/ตาย | REXT-006 |
| API-249 | POST | `/rooms/{room}/export-tokens` | auth ws + `export-issue` | `{name* ≤80, expires_at? (future date)}` | **201** `{token: {...แถวจาก API-248 บวก `token` = plaintext — จุดเดียวบน wire ที่ plaintext เกิด (rex_ + 64 hex)}}` · 422 validation · 429 (`export-issue` 10/min ต่อ user) · audit `room_export.token_issued` | REXT-001/002 |
| API-250 | DELETE | `/rooms/{room}/export-tokens/{tokenId}` | auth ws | — | **204** — resolve ด้วย room + id (ULID ของห้องอื่นในพาธ = 404) · idempotent: revoke ซ้ำ = 204 ไม่มี audit แถวที่สอง · 403 `ROOM_FORBIDDEN` · audit `room_export.token_revoked` | REXT-006 |

> Filament resource `room-export-tokens` (system admin, cross-workspace) = ออก (CreateAction `->using()`, plaintext ใน one-time persistent notification + no-store) / Revoke / Rotate — ไม่มี route API ของตัวเอง, ผ่าน service เดียวกับ member tier

---

## 9. Realtime Events

ทุก event payload = `{ "event": "<name>", "workspace_id": "...", "data": {...}, "emitted_at": "<iso>" }`

| ID | Channel | Event | data | ทริกเกอร์ |
|---|---|---|---|---|
| EVT-001 | private-user.{uid} | `room.created` | `{room_summary}` | ถูกเพิ่มเข้าห้องใหม่ / DM ใหม่ |
| EVT-002 | private-room.{rid} | `room.updated` | `{room: {id, name, description, avatar, settings, member_count}}` | FR-ROOM-007 |
| EVT-003 | private-room.{rid} + private-user (ทุก member) | `room.deleted` | `{room_id}` | FR-ROOM-008 |
| EVT-004 | private-room.{rid} | `room.member_added` | `{room_id, members:[room_member], actor_id}` | FR-ROOM-004 |
| EVT-005 | private-room.{rid} + private-user.{removed} | `room.member_removed` | `{room_id, user_id, actor_id, reason: removed|left}` | FR-ROOM-004/005 |
| EVT-006 | private-room.{rid} | `room.member_role_changed` | `{room_id, user_id, role}` | FR-ROOM-006 |
| EVT-010 | private-room.{rid} | `message.created` | `{message}` | FR-MSG-001 |
| EVT-011 | private-room.{rid} | `message.updated` | `{message}` | FR-MSG-005 |
| EVT-012 | private-room.{rid} | `message.deleted` | `{message_id, room_id, seq, delete_reason}` | FR-MSG-006 |
| EVT-013 | private-room.{rid} | `room.read` | `{room_id, user_id, last_read_seq}` | FR-READ-001 |
| EVT-014 | private-room.{rid} (client whisper) | `typing` | `{user_id, display_name}` | FR-RT-003 |
| EVT-015 | private-user.{uid} | `room.activity` | `{room_id, last_seq, last_message_preview, unread_count}` | ทุก message ในห้องที่ user ไม่ได้ subscribe (DEC-009) |
| EVT-020 | private-user.{uid} | `workspace.member_added` | `{workspace, role}` | FR-ADM-005 |
| EVT-021 | private-user.{uid} | `workspace.member_removed` | `{workspace_id}` | FR-ADM-006 |
| EVT-022 | private-workspace.{wid} | `user.updated` | `{user}` — superseded by EVT-087 (`{user_id}` only, DEC-088); clients must refetch rather than read the payload | FR-PROF-001 |
| EVT-023 | private-workspace.{wid} | `user.status_changed` | `{user_id, status}` | FR-ADM-003 |
| EVT-024 | private-user.{uid} | `workspace.unread_changed` | `{workspace_id, unread_rooms_count, total_unread}` | ทุกครั้งที่ unread ของ user เปลี่ยน (debounce 500ms) |
| EVT-025 | private-user.{uid} | `session.revoked` | `{session_id, reason}` | FR-AUTH-003 |
| EVT-030 | private-user.{uid} | `attachment.ready` / `attachment.failed` | `{attachment}` | FR-MEDIA-001 |
| EVT-040 | presence-workspace.{wid} | (Pusher `member_added/removed`) | `{user_id}` | FR-RT-004 |
| EVT-050 | private-user.{uid} | `ai.message.started` | `{conversation_id, message_id}` | FR-AI-003 |
| EVT-051 | private-user.{uid} | `ai.message.delta` | `{conversation_id, message_id, index, delta}` | ทุก flush (FR-AI-003) |
| EVT-052 | private-user.{uid} | `ai.message.completed` | `{message}` (status completed/cancelled) | FR-AI-003/004 |
| EVT-053 | private-user.{uid} | `ai.message.failed` | `{conversation_id, message_id, error_code}` | FR-AI-003 |
| EVT-054 | private-user.{uid} | `ai.conversation.compacted` | `{conversation_id, summary_up_to_seq}` | FR-AI-005 (P1 UI marker) |
| EVT-055 | private-user.{uid} | `ai.conversation.updated` | `{conversation_summary}` | title/archive เปลี่ยน |
| EVT-056 | private-user.{uid} | `ai.conversation.deleted` | `{conversation_id}` | FR-AI-002 |
| EVT-057 | private-user.{uid} | `ai.memories.changed` | `{added:int, updated:int, deleted:int}` | หลัง ExtractMemories (client refresh หน้าความจำถ้าเปิดอยู่) |
| EVT-080 | private-public-chat.{rid} (public payload) **+** private-public-chat-staff.{rid} (internal payload) | `public_chat.message.created` | public: `{message}` ไม่มี user ULID/mentions/meta, `reply_to` เป็น snippet เท่านั้น · staff: `{message}` เต็ม | FR-PCHAT-002/016 |
| EVT-081 | ทั้งสอง room channel **+** private-workspace.{wid} (staff) | `public_chat.room.changed` | visitor: `{status_public, can_send}` เท่านั้น — และ **งดส่งทั้ง frame** เมื่อ transition นั้นไม่ขยับค่าที่ visitor เห็น (DEC-074) · staff: `{status, assigned_to:{id,username,display_name}\|null, claimed_at, first_response_at}` ส่งทุกครั้งเสมอ | FR-PCHAT-009/034 |
| EVT-082 | private-workspace.{wid} | `public_chat.room.created` | `{staff_room}` (list liveness + badge) | FR-PCHAT-001/005 |
| EVT-083 | ทั้งสอง room channel | `public_chat.message.deleted` | `{message_id, room_id, seq}` | FR-PCHAT-002 |
| EVT-084 | ทั้งสอง room channel | `public_chat.attachment.ready` / `.failed` | `{attachment}` — แทน `private-user.{uploader_id}` ซึ่งเป็น channel ตายเมื่อ `uploader_id` NULL | FR-PCHAT-020 |
| EVT-085 | ทั้งสอง room channel | `public_chat.typing` | visitor: `{sender_kind}` เท่านั้น (ไม่มี username) · staff: `{sender_kind, user_id?, display_name?}` | FR-PCHAT-016 |
| EVT-086 | private-user.{id} | `user.updated` | Content-free nudge (`data: []`), emitted after commit only when API-072 changes privacy_mode; clients re-fetch `/me` | FR-NOTI-008/009 |
| EVT-087 | private-workspace.{wid} | `user.updated` | `{user_id}` เท่านั้น (ไม่มี URL/ชื่อ) — ส่งหลัง commit ไปทุก workspace ที่ผู้ใช้เป็นสมาชิก active เมื่อ API-009 เปลี่ยน avatar/display_name จริง (พร้อม EVT-086 ถึงแท็บอื่นของตน); client refetch people/rooms/messages. ทำให้ payload `{user}` ของ EVT-022 เป็น `{user_id}` ในทางปฏิบัติ (DEC-088) | FR-PROF-001, FR-PROF-006 |
| EVT-088 | private-workspace.{wid} | `workspace.updated` | `{workspace_id}` เท่านั้น (ไม่มีชื่อ/URL) — ส่งหลัง commit เมื่อ API-013 เปลี่ยนชื่อหรือรูปจริง; client refetch `/me/workspaces` (แถบข้าง + title แท็บ). ไม่มี system message (workspace ไม่มี timeline) | FR-WS-004, DEC-093 |
| EVT-089 | private-room.{rid} | `message.reactions_changed` | `{room_id, message_id, reactions:[{emoji,count}], actor_id, actor_emoji}` — after commit, only when the stored state changed; NO per-viewer data (`my_reaction` is derived by the client from `actor_emoji` when `actor_id` is itself). No push / unread / notification | FR-MSG-012, DEC-098 |

กติกา client (`packages/chat-core`):
- ทุก event ผ่าน `EventRouter` → reducer ของ store; **ห้าม** component subscribe echo โดยตรง
- `message.created` ที่ seq ไม่ต่อเนื่อง → trigger gap-fill ก่อน apply
- event ที่มาถึงก่อน REST response ของตัวเอง (เช่นส่งข้อความแล้ว WS มาก่อน 201) → dedupe ด้วย `client_message_id`
- `ai.message.delta` ต้อง apply ตาม `index` ต่อเนื่อง; กระโดด → refetch `GET /ai/messages/{id}` (TC-CORE-041); `ai.message.completed` เป็น authoritative แทน content ทั้งก้อน
- **ข้อยกเว้นที่บันทึกไว้ (FR-PCHAT-016)**: หน้า `/support/:code` สร้าง Echo instance ของตัวเองและ subscribe โดยตรง เพราะ provider ที่ใช้ร่วมผูกกับ access token ของบัญชีและ visitor ไม่มีบัญชี — แบบเดียวกับหน้า public meeting; ทุก surface ภายในยังห้าม subscribe ตรงตามเดิม

---

## 10. Push Notification Payloads

```jsonc
// FCM (Android/Web) — data-only + notification สำหรับ web
{
  "collapse_key": "<room_id>",
  "notification": { "title": "Platform", "body": "Tony: deploy เสร็จแล้ว", "icon": "..." },   // web เท่านั้น
  "data": { "type": "message", "workspace_id": "…", "room_id": "…", "message_id": "…", "seq": "1200",
            "title": "Platform", "body": "Tony: deploy เสร็จแล้ว", "badge": "7", "sender_avatar": "…" },
  "android": { "priority": "high", "notification": { "channel_id": "messages", "tag": "<room_id>" } },
  "apns": { "headers": { "apns-collapse-id": "<room_id>", "apns-priority": "10" },
            "payload": { "aps": { "alert": {"title":"…","body":"…"}, "badge": 7, "sound": "default",
                                  "thread-id": "<room_id>", "mutable-content": 1 } } }
}
// types อื่น: "room_added" {workspace_id, room_id}, "workspace_added" {workspace_id}, "session_revoked" {}, "mention" (เหมือน message + mention:true),
// "public_chat_message" {workspace_id, public_chat_room_id, message_id, seq} title=customer_name, collapse_key=public_chat_room_id, channel `messages` — ส่งเฉพาะ assigned_to; ห้องที่ยังไม่มีผู้รับผิดชอบ "ไม่ส่งหาใครเลย" โดยตั้งใจ (FR-PCHAT-015),
// "ai_completed" {conversation_id, message_id} title="AI Assistant" body=title ของ conversation หรือ "ตอบเสร็จแล้ว" (ไม่ใส่เนื้อหาคำตอบใน push), collapse_key=conversation_id, channel `ai`
```
- Android channels: `messages` (default), `mentions` (high), `system`, `ai` (default, ไม่มีเสียงถ้า sound=false)
- `preview_in_push=false` → body = "ข้อความใหม่" และไม่ส่ง sender_avatar
- FR-NOTI-008 `privacy_mode=true` (ของ **ผู้รับ**) → title = "Banana Chat", body = บรรทัด generic ตามชนิดใน `users.locale` ของผู้รับ (message/photo/video/file/call/mention), ไม่มีชื่อห้อง/ชื่อผู้ส่ง/avatar/ข้อความใน **ทุก** sub-block (notification, android, apns alert, webpush.notification และ `data` copies) — ดู `PrivacyMasker`; `data` (room_id, message_id, seq) และ collapse_key คงไว้เพราะเป็น opaque id สำหรับ deep-link/grouping

---

## 11. Non-Functional Requirements

### 11.1 Performance
| ID | Requirement | Target | วัดอย่างไร |
|---|---|---|---|
| NFR-PERF-001 | API latency (write) | p95 ≤ 300 ms, p99 ≤ 800 ms | Sentry perf / k6 |
| NFR-PERF-002 | API latency (read list/messages) | p95 ≤ 200 ms | k6 กับห้อง 100k ข้อความ |
| NFR-PERF-003 | Realtime delivery (ส่ง → ผู้รับ online เห็น) | p95 ≤ 500 ms | client instrumentation ส่ง `emitted_at` เทียบ receive |
| NFR-PERF-004 | Concurrent WS connections | 2,000 ต่อ Reverb instance โดย CPU < 70% | k6 ws scenario |
| NFR-PERF-005 | Throughput | 1,000 msg/min sustained, burst 100 msg/s | k6 |
| NFR-PERF-006 | Cold start mobile → เห็นห้อง | ≤ 1.5 วิ (จาก cache) | manual + Sentry |
| NFR-PERF-007 | Room list initial load | ≤ 1 RTT: endpoint เดียวคืน 50 ห้องพร้อม preview | code review |
| NFR-PERF-008 | Image thumbnail ready | ≤ 5 วิ หลัง complete (p95) | job metrics |
| NFR-PERF-009 | AI: เวลาจาก 202 → delta แรกถึง client | ≤ provider first-token + 300 ms (overhead ฝั่งเรา p95 ≤ 300 ms) | `latency_first_token_ms` |
| NFR-PERF-010 | AI: queue `ai` มี worker เพียงพอให้ไม่รอคิว > 2 วิ ที่ 50 generation พร้อมกัน | p95 ≤ 2 วิ | Horizon wait time |

### 11.2 Security
| ID | Requirement |
|---|---|
| NFR-SEC-001 | HTTPS เท่านั้น, HSTS, TLS 1.2+; WebSocket ผ่าน wss |
| NFR-SEC-002 | Password argon2id; token เก็บเป็น hash; refresh rotation + reuse detection |
| NFR-SEC-003 | Token บน client: web = memory + refresh ใน `httpOnly` cookie? → **DEC-011: ใช้ localStorage สำหรับ refresh, memory สำหรับ access** (เพราะ mobile/web ใช้ flow เดียวกัน) ; mobile = SecureStore/Keychain |
| NFR-SEC-004 | Workspace isolation ผ่าน global scope + policy + test ทุก endpoint (TC-WS-008..012, TC-PERM-*) |
| NFR-SEC-005 | ไม่ render HTML จาก user input; markdown-lite ผ่าน whitelist; link เปิด `rel="noopener noreferrer"` |
| NFR-SEC-006 | ไฟล์: sniff mime, block executable, strip EXIF, SVG เป็น attachment เท่านั้น, `Content-Disposition` ถูกต้อง, ไม่ serve จาก origin เดียวกับ app (subdomain `files.`) |
| NFR-SEC-007 | Rate limit ทุก endpoint (default 120/min/user; login/upload มีค่าเฉพาะ) |
| NFR-SEC-008 | Security headers: CSP (script-src self + hashes), X-Frame-Options DENY, Referrer-Policy strict-origin |
| NFR-SEC-009 | Audit log ครอบ: auth events, admin actions, moderation, settings, ทุก delete |
| NFR-SEC-010 | Secrets ใน env/Coolify secrets ไม่ commit; `.env.example` ครบ |
| NFR-SEC-011 | Dependency audit ใน CI (composer audit, pnpm audit) — fail on high/critical |
| NFR-SEC-012 | Admin Panel: IP allowlist (env), 2FA (P1), session timeout 30 นาที idle |
| NFR-SEC-013 | Encryption at rest: MinIO SSE-S3 เปิด, Postgres volume encrypted ระดับ disk |
| NFR-SEC-014 | PDPA (พ.ร.บ.คุ้มครองข้อมูลส่วนบุคคล): มีขั้นตอน export ข้อมูลผู้ใช้ (admin), ลบ/ปิดบัญชี, retention ตั้งได้, log การเข้าถึงข้อมูลโดย admin |
| NFR-SEC-015 | Mobile: certificate pinning (P1), ไม่ log token, ปิด screenshot ในหน้า login (Android FLAG_SECURE — P2) |
| NFR-SEC-016 | AI provider key: เข้ารหัสด้วย APP_KEY ใน DB, ไม่ปรากฏใน log/response/Livewire state, แสดงแค่ 4 ตัวท้าย, rotation ผ่าน admin เท่านั้น + audit |
| NFR-SEC-017 | AI egress: request ออกได้เฉพาะ `base_url` ที่ตั้ง; กัน SSRF (ห้าม private IP เว้น env), https เท่านั้น; nginx/firewall allowlist host ของ provider (TASK-INF-014) |
| NFR-SEC-018 | AI data: เนื้อหาบทสนทนา AI และ memories ไม่ถูก log, ไม่ถูกส่งไป Sentry (scrub), ไม่ถูกใช้ train (ตรวจ ToS ของ provider — OQ-013), ผู้ใช้ต้องยอมรับการเปิดเผยก่อนใช้ (FR-AI-013) |

### 11.3 Reliability & Operations
| ID | Requirement |
|---|---|
| NFR-OPS-001 | Uptime ≥ 99.5%/เดือน; maintenance window ประกาศล่วงหน้า 24 ชม. |
| NFR-OPS-002 | Backup: Postgres `pg_dump` ทุก 6 ชม. เก็บ 30 วัน + WAL archiving (P1); MinIO mirror ไป bucket สำรอง ทุกวัน; ทดสอบ restore ทุกไตรมาส (runbook) |
| NFR-OPS-003 | RPO ≤ 6 ชม., RTO ≤ 4 ชม. |
| NFR-OPS-004 | `/health` ตรวจ db, redis, storage, reverb, queue lag; Coolify/uptime monitor ยิงทุก 1 นาที |
| NFR-OPS-005 | Structured JSON logs (request_id, user_id, workspace_id) → เก็บ 30 วัน; ห้าม log body ข้อความ/password/token |
| NFR-OPS-006 | Sentry: API, web, mobile (with source maps); alert เมื่อ error rate > 1% หรือ queue lag > 60 วิ |
| NFR-OPS-007 | Zero-downtime deploy: migrate ก่อน (backward compatible), rolling restart worker/reverb; Reverb restart → client reconnect + catch-up (FR-RT-002) |
| NFR-OPS-008 | Feature flags (`app_settings.flags`) สำหรับ typing, presence, search, mentions, ai, ai_memory เพื่อเปิดทีละส่วน |
| NFR-OPS-011 | AI: queue `ai` แยก worker (timeout 660s, concurrency ตั้งได้); alert เมื่อ provider error rate > 10%/5 นาที หรือ first-token p95 > 15 วิ; circuit breaker: error ติดกัน 20 ครั้ง → หยุดรับ 60 วิ ตอบ `503 AI_PROVIDER_ERROR` ทันที |
| NFR-OPS-009 | Migration ต้อง reversible; migration ที่ lock ตารางใหญ่ต้องระบุ `CONCURRENTLY` |
| NFR-OPS-010 | Runbooks: deploy, rollback, restore DB, rotate secrets, purge user data, scale Reverb |

### 11.4 Scalability (ออกแบบเผื่อ)
- API stateless → scale แนวนอนหลัง nginx; Reverb หลาย instance ผ่าน Redis pub/sub scaling; worker แยก queue `media`, `push`, `default`, `retention`, `ai` (long-running, แยก process) พร้อม priority
- Messages partition by `room_id` hash (P2) ถ้าเกิน 50M แถว; attachments แยก bucket ต่อ ws (P2)

### 11.5 Compatibility
- Web: Chrome/Edge/Firefox/Safari 2 เวอร์ชันล่าสุด; responsive ≥ 360px (mobile web ใช้ได้แต่ไม่ push บน iOS Safari)
- iOS 16+, Android 10+ (API 29)
- Accessibility: keyboard navigation ครบใน web, contrast AA, screen reader label บนปุ่มหลัก (NFR-A11Y-001)

---

## 12. Testing Strategy & Test Case Catalog

### 12.1 หลักการ
```
        E2E (Playwright web / Maestro mobile)   ~40 flows   — ทุก release
      Integration / Feature (Pest HTTP + DB)     ~400 cases  — ทุก PR
    Unit (Pest domain / Vitest chat-core / RTL)   ~800 cases  — ทุก commit
  Contract (OpenAPI ↔ routes ↔ generated client)             — ทุก PR
```
- **ทุก FR ต้องมี TC อย่างน้อย 1 ตัว และทุก AC ต้องมี assertion** — reviewer ใช้ตาราง traceability (12.9) ตรวจ
- **ชื่อ test ต้องมี TC ID**: Pest `it('TC-MSG-001 creates message with next seq', ...)`, Vitest `test('TC-CORE-001 …')`
- Test ที่ fail = block merge; ไม่มี `skip` โดยไม่มี OQ อ้างอิง
- ห้าม mock DB ใน feature test (ใช้ Postgres จริงใน CI service container) เพราะ citext/tsvector/trgm
- ใช้ `Carbon::setTestNow()` / `vi.useFakeTimers()` สำหรับทุกอย่างที่ขึ้นกับเวลา (edit window, lockout, expiry)

### 12.2 Tooling ต่อ platform
| Platform | Unit | Integration | E2E | Coverage gate |
|---|---|---|---|---|
| Backend (Laravel) | Pest 3 — `tests/Unit/Domain/**` ไม่แตะ DB | Pest Feature — `tests/Feature/Api/**` Postgres + Redis จริง, `Storage::fake`, `Http::fake` (FCM), `Event::fake`/`Queue::fake` เฉพาะที่ระบุ | — | Domain ≥ 85%, รวม ≥ 75% |
| chat-core (TS) | Vitest, fake timers, in-memory adapters | Vitest กับ mock transport (WS + REST) | — | ≥ 90% |
| Web | Vitest + React Testing Library + MSW | RTL หน้าเต็มกับ MSW + mock Echo | Playwright ต่อ API จริง (docker compose ci) | components ≥ 60% |
| Mobile | Jest + RN Testing Library | Jest กับ SQLite in-memory (better-sqlite3 adapter) | Maestro บน emulator/simulator (CI nightly) | ≥ 60% |
| Admin (Filament) | — | Pest Livewire tests | Playwright smoke | รวมใน backend |
| Contract | `spectral lint openapi.yaml` | Pest: ทุก response ผ่าน `openapi-psr7-validator` middleware ใน test env | — | routes ↔ spec diff = 0 |
| Load | — | k6: `send-message.js`, `ws-fanout.js`, `room-list.js`, `ai-stream.js` (mock provider) | — | ตาม NFR-PERF |
| AI provider | `Http::fake()` ด้วย fixture SSE streams ใน `tests/Fixtures/ai/*.sse` (ปกติ, usage ท้าย, ตัดกลางบรรทัด, error 400/429/500, ช้า) | mock provider container (`infra/mock-ai`) สำหรับ E2E/load — ไม่เรียก provider จริงใน CI | — | — |
| Security | `composer audit`, `pnpm audit` | OWASP ZAP baseline (weekly) | — | 0 high/critical |

### 12.3 Backend test conventions
- Factories: `UserFactory` (states: `admin`, `suspended`, `mustChangePassword`, `aiConsented`), `WorkspaceFactory`, `RoomFactory` (`dm()`, `group()`, `withMembers(n)`), `MessageFactory` (`system()`, `deleted()`, `withAttachments()`), `AttachmentFactory` (`ready()`, `pending()`), `AiProviderFactory` (`default()`, `withWindow(n)`), `AiConversationFactory` (`withTurns(n)`, `withSummary()`), `AiUserMemoryFactory`
- AI helper: `fakeAiStream(chunks, usage?)` สร้าง `Http::fake` response แบบ streaming; `assertAiRequest(fn)` ตรวจ body ที่ส่งไป provider
- Helper: `actingAsMember(User $u, Workspace $ws)` set bearer + header; `assertErrorCode($response, 'MSG_TOO_LONG')`
- Seeder `TestScenario::twoWorkspacesSharedUser()` ใช้ใน isolation tests
- ทุก feature test ตรวจ: status, error code, DB state, events broadcast (`Event::assertDispatched`), jobs queued, audit row

### 12.4 Test Case Catalog — Backend

#### AUTH
| TC | ทดสอบ | ชนิด |
|---|---|---|
| TC-AUTH-001 | login สำเร็จ → 200, access/refresh, user, workspaces, session+device ถูกสร้าง, audit `auth.login` | Feature |
| TC-AUTH-002 | username case-insensitive | Feature |
| TC-AUTH-003 | password ผิด → 401 `AUTH_INVALID_CREDENTIALS`, `failed_login_count`+1 | Feature |
| TC-AUTH-004 | username ไม่มี → 401 code เดียวกัน, response time ใกล้เคียง (ไม่ leak) | Feature |
| TC-AUTH-005 | suspended/deactivated → 403 `AUTH_ACCOUNT_DISABLED` | Feature |
| TC-AUTH-006 | `must_change_password` → token เข้า `/rooms` ได้ 403 `AUTH_PASSWORD_CHANGE_REQUIRED`, เข้า `/me` ได้ | Feature |
| TC-AUTH-007 | login ไม่มี ws → 200 `workspaces=[]` | Feature |
| TC-AUTH-008 | เกิน max_sessions → session เก่าสุด revoked + `session.revoked` broadcast | Feature |
| TC-AUTH-009 | refresh สำเร็จ → token ใหม่ทั้งคู่, เก่า revoked reason=rotation, `expires_at` เลื่อน | Feature |
| TC-AUTH-010 | refresh ด้วย token ที่ rotate แล้ว → 401 `AUTH_REFRESH_REUSED` + session ทั้งชุด revoked + audit | Feature |
| TC-AUTH-011 | refresh หมดอายุ → 401 `AUTH_REFRESH_EXPIRED` | Feature |
| TC-AUTH-012 | access token หมดอายุ (time travel 61 นาที) → 401 `AUTH_TOKEN_EXPIRED` | Feature |
| TC-AUTH-013 | logout → 204, token ใช้ต่อ 401, push token ของ device ถูกลบ | Feature |
| TC-AUTH-014 | logout-all → ทุก session revoked | Feature |
| TC-AUTH-015 | GET sessions แสดง `is_current` ถูกต้อง | Feature |
| TC-AUTH-016 | DELETE session อื่น → device นั้นได้ `session.revoked` | Feature |
| TC-AUTH-017 | change-password สำเร็จ → hash เปลี่ยน, `must_change_password=false`, session อื่น revoked, ปัจจุบันยังใช้ได้ | Feature |
| TC-AUTH-018 | current password ผิด → 422 `AUTH_CURRENT_PASSWORD_WRONG` | Feature |
| TC-AUTH-019 | new = current → 422 `AUTH_PASSWORD_REUSED` | Feature |
| TC-AUTH-020 | `PasswordPolicy::validate` สั้นกว่า 10 → fail | Unit |
| TC-AUTH-021 | ไม่มีตัวเลข / ไม่มีตัวอักษร → fail | Unit |
| TC-AUTH-022 | เท่ากับ username (case-insens.) → fail | Unit |
| TC-AUTH-023 | อยู่ใน common list → fail; unicode ยาวพอ → pass | Unit |
| TC-AUTH-024 | hash เป็น argon2id และ `needsRehash` เมื่อ params เปลี่ยน | Unit |
| TC-AUTH-025 | 6 request/นาที จาก IP เดียว → 429 | Feature |
| TC-AUTH-026 | ผิด 10 ครั้ง → `locked_until` set, request ถัดไป 423 + `retry_after_seconds` | Feature |
| TC-AUTH-027 | หลัง 15 นาที login ได้ | Feature |
| TC-AUTH-028 | login สำเร็จ reset counter | Feature |
| TC-AUTH-029 | ws route ไม่มี header → 400 `WS_HEADER_REQUIRED` | Feature |
| TC-AUTH-030 | header ws ที่ไม่ใช่ member → 403 `WS_FORBIDDEN` | Feature |
| TC-AUTH-031 | ws archived → 403 `WS_ARCHIVED` | Feature |
| TC-AUTH-032 | middleware order: account suspended ระหว่าง session → 403 ทุก request | Feature |
| TC-AUTH-039 | API-236 — รหัสถูกต้อง → 204, session/token อื่นของผู้ใช้ยังใช้ได้ทุกตัว (ไม่ issue/rotate/revoke) | Feature |
| TC-AUTH-040 | API-236 — รหัสผิด → 422 `INVALID_PASSWORD`, session ยัง valid | Feature |
| TC-AUTH-041 | API-236 — เกิน 8 ครั้ง/นาที → 429 (limiter `verify-password` per user+IP) | Feature |
| TC-AUTH-042 | API-236 — ไม่ authenticated → 401; ไม่ส่ง password → 422 | Feature |
| TC-AUTH-043 | API-236 — บัญชี must_change_password เรียกได้ (อยู่นอก password.fresh โดยตั้งใจ) | Feature |

#### WS (Workspace)
| TC | ทดสอบ | ชนิด |
|---|---|---|
| TC-WS-001 | `/me/workspaces` คืนเฉพาะ active + membership active พร้อม role | Feature |
| TC-WS-002 | `unread_rooms_count` ถูกต้อง (ไม่นับ muted) | Feature |
| TC-WS-003 | ws archived ไม่แสดง | Feature |
| TC-WS-004 | สลับ header ws → room list เปลี่ยนชุด | Feature |
| TC-WS-005 | ถอดจาก ws → `workspace.member_removed` broadcast ไป private-user | Feature |
| TC-WS-006 | `workspace.unread_changed` ถูก emit เมื่อ unread เปลี่ยน (debounce) | Feature |
| TC-WS-007 | assign เข้า ws → `workspace.member_added` | Feature |
| TC-WS-008 | user อยู่ 2 ws: GET room ของ ws B ด้วย header ws A → 404 | Feature |
| TC-WS-009 | POST message ไปห้อง ws B ด้วย header A → 404 | Feature |
| TC-WS-010 | attachment ของ ws B เรียกด้วย header A → 404 | Feature |
| TC-WS-011 | search ด้วย header A ไม่เจอข้อความ ws B | Feature |
| TC-WS-012 | members directory ไม่แสดง user ที่อยู่แค่ ws B | Feature |
| TC-WS-013 | FR-WS-004/DEC-093 — owner และ admin แก้ชื่อ ws ได้ (trim, slug คงเดิม); member → 403 `WS_FORBIDDEN` (ทั้งชื่อและรูป) | Feature |
| TC-WS-014 | WA ตั้ง member→admin ได้; ตั้ง owner → 403 | Feature |
| TC-WS-015 | WA ถอด member ได้; ถอด owner → 403 | Feature |
| TC-WS-016 | owner ตั้ง owner ใหม่ → ตนเป็น admin | Feature |
| TC-WS-017 | ถอด member → ถูกถอดจากทุกห้อง + system messages | Feature |
| TC-WS-018 | audit `workspace.member_role_changed` | Feature |
| TC-WS-019 | `/members?q=to` เจอทั้ง display_name/username, paginate | Feature |
| TC-WS-020 | deactivated user ไม่แสดง | Feature |
| TC-WS-021 | presence field มาจาก Redis | Feature |
| TC-WS-025 | FR-WS-004 — ชื่อว่าง/ช่องว่างล้วน/>100 → 422; ชื่อเดิมหรือ body ว่าง → 200 ไม่มี event และไม่มี audit | Feature |
| TC-WS-026 | FR-WS-004 — admin ตั้ง/เปลี่ยน/ลบรูป; member เห็นผ่าน GET /workspace และ /me/workspaces; 3 events | Feature |
| TC-WS-027 | FR-WS-004 — รูปของคนอื่น/ยัง pending/ผิด kind/id ไม่มีจริง → 422 `AVATAR_INVALID` และไม่บันทึก | Feature |
| TC-WS-028 | FR-WS-004 — เปลี่ยนชื่อ+รูปใน PATCH เดียว → event เดียวไม่มี URL/ชื่อ + audit เดียวระบุ fields | Feature |
| TC-WS-029 | FR-WS-004 — orphan purge ไม่ลบรูปที่ ws ชี้อยู่ และเก็บกวาดได้หลังถูกแทนที่/ลบ | Feature |
| TC-WS-030 | FR-WS-004 — admin ของ ws A แก้ ws B (ผ่าน header) → 403 | Feature |
| TC-WS-031 | FR-WS-004/DEC-093 — system admin ที่เป็นแค่ member ของ ws แก้ชื่อได้ → 200 | Feature |

#### ROOM
| TC | ทดสอบ | ชนิด |
|---|---|---|
| TC-ROOM-001 | สร้าง DM ใหม่ → 201, dm_key ถูกต้อง, 2 room_members role=member | Feature |
| TC-ROOM-002 | สร้าง DM ซ้ำ (ทั้งสองทิศทาง) → 200 ห้องเดิม | Feature |
| TC-ROOM-003 | DM กับตัวเอง → 422 `ROOM_DM_SELF` | Feature |
| TC-ROOM-004 | target ไม่อยู่ ws → 404 | Feature |
| TC-ROOM-005 | race: 20 parallel create DM → 1 ห้อง | Feature (concurrency) |
| TC-ROOM-006 | อีกฝ่ายได้ `room.created` | Feature |
| TC-ROOM-007 | สร้าง group → 201, creator=owner, system msg seq=1 | Feature |
| TC-ROOM-008 | name ว่าง/101 ตัว → 422 | Feature |
| TC-ROOM-009 | member_ids มีคนนอก ws → 404 | Feature |
| TC-ROOM-010 | member_ids ว่าง → ห้องคนเดียว | Feature |
| TC-ROOM-011 | เกิน max_members → 422 `ROOM_FULL` | Feature |
| TC-ROOM-012 | ทุก member ได้ `room.created` + push job ยกเว้น creator | Feature |
| TC-ROOM-013 | room list เรียง last_message_at desc, มี unread_count/my_role/other_user | Feature |
| TC-ROOM-014 | filter=unread คืนเฉพาะ unread>0 | Feature |
| TC-ROOM-015 | ห้องที่ hidden ไม่มาใน filter=all แต่มาใน hidden | Feature |
| TC-ROOM-016 | cursor pagination ไม่ซ้ำไม่ข้าม (100 ห้อง limit 30) | Feature |
| TC-ROOM-017 | member เพิ่มคนได้เมื่อ `who_can_add_members=everyone` | Feature |
| TC-ROOM-018 | `admins` → member 403 | Feature |
| TC-ROOM-019 | เพิ่มคนที่อยู่แล้ว → already[] ไม่มี system msg | Feature |
| TC-ROOM-020 | เพิ่มคนที่เคยออก → left_at NULL, last_read_seq=last_seq | Feature |
| TC-ROOM-021 | ถอดโดย member → 403; โดย admin → 204 + system msg + event ไปคนถูกถอด | Feature |
| TC-ROOM-022 | ถอด owner → 403 | Feature |
| TC-ROOM-023 | admin ถอด admin → 403; owner ถอด admin → 204 | Feature |
| TC-ROOM-024 | member_count อัปเดตถูกต้องหลังเพิ่ม/ถอด | Feature |
| TC-ROOM-025 | เพิ่มคนใน DM → 422 `ROOM_DM_IMMUTABLE` | Feature |
| TC-ROOM-026 | member leave → 204, system msg, event | Feature |
| TC-ROOM-027 | owner leave ขณะมีคนอื่น → 422 `ROOM_OWNER_CANNOT_LEAVE` | Feature |
| TC-ROOM-028 | owner leave คนสุดท้าย → ห้อง soft deleted | Feature |
| TC-ROOM-029 | leave DM → 422 | Feature |
| TC-ROOM-030 | owner โอน owner → target=owner, self=admin, system msg | Feature |
| TC-ROOM-031 | admin โอน owner → 403 | Feature |
| TC-ROOM-032 | owner/admin ตั้ง admin ได้ | Feature |
| TC-ROOM-033 | admin ถอด admin → 403 | Feature |
| TC-ROOM-034 | ตั้ง role คนที่ไม่ใช่ member → 404 | Feature |
| TC-ROOM-035 | แก้ชื่อ → system msg `room_renamed` + `room.updated` | Feature |
| TC-ROOM-036 | `who_can_edit_info=admins` member → 403 | Feature |
| TC-ROOM-037 | member แก้ settings → 403 | Feature |
| TC-ROOM-038 | avatar ต้องเป็น attachment kind=avatar ของ ws | Feature |
| TC-ROOM-039 | แก้ DM → 422 | Feature |
| TC-ROOM-040 | owner ลบ → 204, deleted_at, purge_after=+30d, `room.deleted` ทุก member, audit | Feature |
| TC-ROOM-041 | admin ห้อง ลบ → 403; WS admin ลบ → 204 | Feature |
| TC-ROOM-042 | ลบแล้ว GET/POST → 404 | Feature |
| TC-ROOM-043 | ลบ DM → 422 | Feature |
| TC-ROOM-044 | PurgeDeletedRooms ลบ messages/attachments/members + MinIO objects | Feature (job) |
| TC-ROOM-045 | ห้องที่ลบไม่อยู่ใน room list / search | Feature |
| TC-ROOM-046 | hide → หายจาก list | Feature |
| TC-ROOM-047 | ข้อความใหม่เข้า → unhide อัตโนมัติ + `room.created`/`room.activity` | Feature |
| TC-ROOM-048 | unhide manual | Feature |
| TC-ROOM-049 | hide ห้องที่ไม่ใช่ member → 404 | Feature |
| TC-ROOM-050 | pin → มาก่อนใน list | Feature |
| TC-ROOM-051 | pin เกิน 10 → 422 `ROOM_PIN_LIMIT` | Feature |
| TC-ROOM-052 | unpin idempotent | Feature |
| TC-ROOM-053 | GET room มี settings, my_role, member_count | Feature |
| TC-ROOM-054 | GET members paginate + presence | Feature |
| TC-ROOM-055 | non-member GET → 404 | Feature |
| TC-ROOM-070 | secret DM สร้างได้ แยกจาก DM ปกติคนเดียวกัน (namespace `dm_key` แยก); DM ปกติ dedupe ไม่กระทบ; secret DM dedupe ใน namespace ตัวเองขณะยังมีชีวิต | Feature |
| TC-ROOM-071 | secret group → 201; `secret_expires_at = created + expiry_days`; สมาชิกครบ; wire มี `is_secret`/`secret_expires_at` | Feature |
| TC-ROOM-072 | `expiry_days` 0/31/-1/ไม่ใช่ int → 422; มี `secret` ไม่มี `expiry_days` → 422; มี `expiry_days` ไม่มี `secret` → 422; ขอบ 1/30 ผ่าน (ทั้ง dm/group) | Feature |
| TC-ROOM-073 | วินาทีสุดท้ายก่อน expiry ใช้ได้; ณ จุดหมดอายุ — room detail/messages/send/read/read-status/members/notes/pins/typing/edit/delete → `410 ROOM_EXPIRED` | Feature |
| TC-ROOM-073b | ณ จุดหมดอายุ — group patch/leave/remove member/change role/delete room → `410` | Feature |
| TC-ROOM-073c | non-member ของห้องลับที่ยังมีชีวิต → `403 ROOM_NOT_MEMBER` เหมือนห้องปกติ (ห้องลับไม่รั่วผ่าน error code) | Feature |
| TC-ROOM-074 | ณ จุดหมดอายุ — `private-room.{rid}` auth 403; call start 404 (ก่อนหน้านั้นผ่าน) | Feature |
| TC-ROOM-075 | ณ จุดหมดอายุ — ห้องหายจาก room list, search ไม่เจอ, unread ไม่นับ; ห้องปกติใน ws เดียวกันยังอยู่ครบ | Feature |
| TC-ROOM-076 | attachment URL: ก่อนหมดอายุ GET ผ่าน; หลังหมดอายุ signed file URL → 404, `GET /attachments/{id}` → 410 | Feature |
| TC-ROOM-077 | presigned GET TTL ของ attachment ที่ผูกห้องลับ ≤ `secret_expires_at` ณ ตอนออก URL; ห้องปกติได้ 60 นาทีเต็ม | Feature |
| TC-ROOM-078 | scheduler: room/messages/members/notes หาย (cascade), attachment mark deleted + queue `PurgeAttachmentFiles` ทันที, audit `room.secret_expired`, EVT-003 ไปถึงทุก member (scalar snapshot), ห้องปกติไม่ถูกแตะ, รันซ้ำ idempotent | Feature |
| TC-ROOM-079 | ห้องลับที่ถูก soft delete (moderation) ก่อนกำหนด — scheduler ยังกวาดที่ deadline เดิม; ไม่ broadcast ซ้ำ | Feature |
| TC-ROOM-080 | call ค้างถูกจบตอน expiry แม้ SFU ตอบ 503 ทุกคำขอ (persist ก่อนแตะ SFU) | Feature |
| TC-ROOM-081 | สร้าง secret DM ใหม่คู่เดิมได้หลังอันเก่าหมดอายุ (reclaim `dm_key`) และใช้งานได้ทันที | Feature |
| TC-ROOM-082 | ห้องปกติ: ไม่มี `is_secret` ใน wire, พฤติกรรมไม่เปลี่ยนแม้ travel ข้ามปี (send/read ยังผ่าน) | Feature |
| TC-ROOM-083 | FR-PROF-008/DEC-090 — owner sets the group photo → 200, signed `avatar`, system message `room_avatar_changed`, URL-free EVT-002 | Feature |
| TC-ROOM-084 | FR-PROF-008/DEC-090 — room admin sets it; rename + photo in one PATCH write both system messages | Feature |
| TC-ROOM-085 | FR-PROF-008/DEC-092 — plain member sets, replaces and removes the photo and renames in one PATCH → 200; every change is a system message by them | Feature |
| TC-ROOM-086 | FR-PROF-008/DEC-090 — foreign / pending / non-avatar / unknown id → 422 `AVATAR_INVALID` (unknown == foreign body) | Feature |
| TC-ROOM-087 | FR-PROF-008/DEC-090 — member re-sending the CURRENT id is a no-op (no 403, no system message) | Feature |
| TC-ROOM-088 | FR-PROF-008/DEC-090 — owner removes with null → avatar null + system message | Feature |
| TC-ROOM-089 | FR-PROF-008/DEC-090 — GIF group photo → `animated` = signed original, thumbs webp | Feature |
| TC-ROOM-090 | FR-PROF-008/DEC-090 — list, show and store carry `room.avatar`; list query count constant in room count | Feature |
| TC-ROOM-091 | FR-PROF-008/DEC-090 — DM rejects the photo; DM `room.avatar` null | Feature |
| TC-ROOM-092 | FR-PROF-008/DEC-090 — FCM payload has no room avatar URL (DEC-087) | Feature |
| TC-ROOM-093 | FR-PROF-008/DEC-090 — ws admin non-member still 403 `ROOM_NOT_MEMBER` | Feature |
| TC-ROOM-094 | FR-PROF-008/DEC-090 — room list preview of the change = `🖼️ เปลี่ยนรูปกลุ่ม` (not blank) | Feature |
| TC-ROOM-095 | FR-PROF-008/DEC-092 — `who_can_edit_info=admins` still gives a member 403 `ROOM_FORBIDDEN` for photo set, photo remove and rename; the owner still can | Feature |
| TC-ROOM-096 | FR-ROOM-007/DEC-092 — member rename → 200, trimmed, `room_renamed` by the member, `RoomUpdated` broadcast | Feature |
| TC-ROOM-097 | FR-ROOM-004/DEC-096 — `GET /members?room_id=` flags exactly the active room members `in_room`; absent without `room_id` | Feature |
| TC-ROOM-098 | FR-ROOM-004/DEC-096 — a member who left is not `in_room`; `q` composes with `room_id` | Feature |
| TC-ROOM-099 | FR-ROOM-004/DEC-096 — non-member caller → 403 `ROOM_NOT_MEMBER`; other-workspace / unknown room → 404; non-ULID → 422 | Feature |
| TC-ROOM-100 | FR-ROOM-004/DEC-096 — picker round trip: search finds a non-member, POST adds them, flag flips, `member_count` +1 | Feature |
| TC-ROOM-101 | FR-ROOM-004/DEC-097 — `member_added` snapshots `members:[{id,display_name}]` for add (already-members skipped) and for group creation | Feature |
| TC-ROOM-102 | FR-ROOM-001/DEC-102 — same pair, two workspaces: DM in W1 then W2 -> two different room ids, both 201, each 200 on repeat | Feature |
| TC-ROOM-103 | FR-ROOM-001/DEC-102 — race recovery still returns the existing room inside one workspace | Feature |
| TC-ROOM-104 | FR-ROOM-001/DEC-102 — index swap migration is safe on a DB that already has one DM per pair | Feature |
| TC-CORE-060 | (client) `deleteRoom` adapter — ลบ messages + แถวใน rooms list + outbox entries ของห้องนั้น โดยไม่กระทบห้องอื่น; outbox `removeRoom` ตัด entry ค้างใน memory/persist; hydrate จาก cache กรองห้องลับหมดอายุก่อนแสดง (offline) | Unit chat-core |

#### PROF
| TC | ทดสอบ | ชนิด |
|---|---|---|
| TC-PROF-001 | PATCH display_name → `user.updated` ทุก ws ที่อยู่ | Feature |
| TC-PROF-002 | display_name 81 ตัว → 422 | Feature |
| TC-PROF-003 | avatar ต้อง kind=avatar, uploader=self, ready | Feature |
| TC-PROF-004 | PATCH username → 422 (ไม่อนุญาต) | Feature |
| TC-PROF-005 | locale/timezone validated จาก list | Feature |
| TC-PROF-006 | FR-PROF-006 — upload kind avatar png → ready with webp thumbs | Feature |
| TC-PROF-007 | FR-PROF-006 — upload kind avatar gif → ready, original kept (animation survives) | Feature |
| TC-PROF-008 | FR-PROF-006 — avatar over `upload.avatar.max_bytes` (5 MB) → 422 `MEDIA_TOO_LARGE` | Feature |
| TC-PROF-009 | FR-PROF-006 — avatar sniffed mime outside jpeg/png/webp/gif → 422 `MEDIA_MIME_MISMATCH` | Feature |
| TC-PROF-010 | FR-PROF-006 — PATCH /me with own ready avatar → 200, avatar.sm/md signed, animated null (png) | Feature |
| TC-PROF-011 | FR-PROF-006 — PATCH /me with gif avatar → animated carries the signed original | Feature |
| TC-PROF-012 | FR-PROF-006 — PATCH /me foreign / unknown / non-avatar / pending → 422 `AVATAR_INVALID`, unknown == foreign body | Feature |
| TC-PROF-013 | FR-PROF-006 — PATCH /me null clears the avatar | Feature |
| TC-PROF-014 | FR-PROF-006 — EVT-087 to every active workspace + EVT-086 on private-user, only on change | Feature |
| TC-PROF-015 | FR-PROF-006 — avatar object on message sender, members list, read receipts and DM counterpart | Feature |
| TC-PROF-016 | FR-PROF-006 — message list query count does not grow with message count (3 senders with avatars) | Feature |
| TC-PROF-017 | FR-PROF-006 — PurgeOrphanAttachments reclaims a replaced avatar past grace, keeps the current one | Feature |
| TC-PROF-018 | FR-PROF-006 / DEC-087 — NotifyMessage FCM payload contains no avatar URL | Feature |
| TC-PROF-019 | FR-PROF-006 — orphan-avatar purge keeps kind=avatar rows referenced by rooms.avatar_attachment_id / workspaces.avatar_attachment_id | Feature |

#### MSG
| TC | ทดสอบ | ชนิด |
|---|---|---|
| TC-MSG-001 | ส่ง text → 201, seq=last_seq+1, rooms.last_* อัปเดต, sender last_read_seq=seq | Feature |
| TC-MSG-002 | `message.created` broadcast ไป private-room + `room.activity` ไป private-user ของ member ที่ไม่ subscribe | Feature |
| TC-MSG-003 | NotifyMessage job dispatched 1 ครั้ง | Feature |
| TC-MSG-004 | body 4001 ตัว → 422 `MSG_TOO_LONG` | Feature |
| TC-MSG-005 | body ว่าง/whitespace ไม่มี attachment → 422 `MSG_EMPTY` | Feature |
| TC-MSG-006 | body มี `<script>` → เก็บ raw, response เป็น string เดิม (escape ที่ client — ทดสอบที่ WEB) | Feature |
| TC-MSG-007 | client_message_id ซ้ำ → 200 ข้อความเดิม, ไม่มี seq ใหม่, ไม่ broadcast ซ้ำ | Feature |
| TC-MSG-008 | client_message_id เดียวกันจากคนละ user → คนละข้อความ | Feature |
| TC-MSG-009 | left member ส่ง → 403 `ROOM_NOT_MEMBER` | Feature |
| TC-MSG-010 | ห้องถูกลบ → 404 | Feature |
| TC-MSG-011 | 50 parallel sends → seq 1..50 ไม่ซ้ำไม่ข้าม | Feature (concurrency) |
| TC-MSG-012 | ส่งเข้าห้องที่ member อื่น hidden → hidden_at NULL | Feature |
| TC-MSG-013 | ส่งพร้อม 2 image ready → type=image | Feature |
| TC-MSG-014 | image+file → type=file; video+video → video | Unit `MessageTypeResolver` |
| TC-MSG-015 | attachment ของ uploader อื่น → 422 `MSG_ATTACHMENT_INVALID` | Feature |
| TC-MSG-016 | attachment ใช้แล้วในข้อความอื่น → 422 | Feature |
| TC-MSG-017 | 11 attachments → 422 `MSG_TOO_MANY_ATTACHMENTS` | Feature |
| TC-MSG-018 | attachment status=processing ส่งได้; failed → 422 | Feature |
| TC-MSG-019 | GET messages default 50 ล่าสุด asc + has_more_before | Feature |
| TC-MSG-020 | `before_seq` / `after_seq` ถูกต้อง, limit clamp 100 | Feature |
| TC-MSG-021 | `around_seq` คืน 25 ก่อน/25 หลัง | Feature |
| TC-MSG-022 | ข้อความที่ลบ → body null, attachments [], deleted_at set, seq คงอยู่ | Feature |
| TC-MSG-023 | reply_to แนบ snippet และ null เมื่อต้นทางลบ | Feature |
| TC-MSG-024 | attachments มี signed URLs + urls_expire_at | Feature |
| TC-MSG-025 | reply_to ข้อความห้องอื่น → 422 `MSG_REPLY_INVALID` | Feature |
| TC-MSG-026 | reply_to ข้อความที่ลบแล้ว → อนุญาต snippet=null | Feature |
| TC-MSG-027 | snippet ตัดที่ 100 ตัว | Unit |
| TC-MSG-028 | reply_to system message → 422 | Feature |
| TC-MSG-029 | sender แก้ภายใน window → 200, edited_at, edit_count=1, message_edits row, `message.updated` | Feature |
| TC-MSG-030 | คนอื่นแก้ → 403 | Feature |
| TC-MSG-031 | เกิน window (time travel) → 422 `MSG_EDIT_WINDOW_EXPIRED` | Feature |
| TC-MSG-032 | window=0 → แก้ได้ตลอด | Feature |
| TC-MSG-033 | แก้ system/deleted → 422 `MSG_NOT_EDITABLE` | Feature |
| TC-MSG-034 | แก้ body เป็นว่างโดยไม่มี attachment → 422 | Feature |
| TC-MSG-035 | แก้ last_message → room preview เปลี่ยน | Feature |
| TC-MSG-036 | แก้ไม่ dispatch push job | Feature |
| TC-MSG-037 | sender ลบ → 204, body null, delete_reason=sender, `message.deleted`, attachment unlink + DeleteAttachment job delay 24h | Feature |
| TC-MSG-038 | room admin ลบของคนอื่น → reason=moderator + audit | Feature |
| TC-MSG-039 | member ลบของคนอื่น → 403 | Feature |
| TC-MSG-040 | WS admin ลบ → 204 | Feature |
| TC-MSG-041 | ลบซ้ำ → 204 | Feature |
| TC-MSG-042 | ลบ last_message → preview เป็นข้อความก่อนหน้าที่ไม่ลบ | Feature |
| TC-MSG-043 | DM: อีกฝ่ายลบ → 403 | Feature |
| TC-MSG-044 | ลบใน DM ที่อีกฝ่าย deactivated → ได้ | Feature |
| TC-MSG-045 | system message sender_id null, ไม่ dispatch push | Feature |
| TC-MSG-046 | unread ไม่นับ system (last_user_seq) | Feature |
| TC-MSG-047 | `system_event` payload ครบทุก kind | Unit |
| TC-MSG-048 | system message แก้/ลบไม่ได้ | Feature |
| TC-MSG-049 | `MentionParser` เจอ `@tony` `@a.b` ไม่เจอ email | Unit |
| TC-MSG-050 | mention คนนอกห้อง → ไม่บันทึก | Feature |
| TC-MSG-051 | `@all` โดย member ในห้อง >20 → ignore | Feature |
| TC-MSG-052 | mention → push แม้ mode=mentions | Feature |
| TC-MSG-053 | แก้ข้อความ re-parse mentions | Feature |
| TC-MSG-054 | `/me/mentions` เรียงใหม่→เก่า | Feature |
| TC-MSG-061 | forward → copy in every target with original author's `forwarded_from`, also in EVT-010 payload | Feature |
| TC-MSG-062 | re-forward keeps the first author | Feature |
| TC-MSG-063 | forwarded attachment has new storage keys; deleting the source keeps the forwarded file | Feature |
| TC-MSG-064 | secret source → 422 MSG_FORWARD_INVALID; secret target → 201 | Feature |
| TC-MSG-065 | non-member source → 403; foreign/non-member/deleted target → 404 and nothing written | Feature |
| TC-MSG-066 | deleted/system message or not-ready attachment → 422 | Feature |
| TC-MSG-067 | message/room count limits → 422 | Feature |
| TC-MSG-068 | replaying the same client_forward_id creates no duplicates | Feature |
| TC-MSG-069 | editing a forwarded message → 422 MSG_NOT_EDITABLE | Feature |
| TC-MSG-070 | forwarded `@user`/`@ai` body creates no mentions and no bot job | Feature |
| TC-MSG-071 | raw metadata never serialized, only forwarded_from | Feature |
| TC-MSG-072 | FR-MSG-012 — PUT sets a reaction; list shows counts and per-viewer `my_reaction` (equal counts ordered by code point) | Feature |
| TC-MSG-073 | replace / remove / idempotent PUT & DELETE; EVT-089 dispatched only on real change with correct actor | Feature |
| TC-MSG-074 | EVT-089 payload has no per-viewer data; `MessageSerializer::forEvent` omits `reactions`/`my_reaction` | Feature |
| TC-MSG-075 | non-emoji / multi-emoji / array / empty / oversize → 422 `REACTION_INVALID`; malformed single clusters (ZWJ / combining marks / stray tags / doubled VS16 / keycap mark / lone or doubled skin tone / VS16+tone / truncated tag flag) → 422; `❤`→`❤️`, `☕`→`☕️`, keycap, flag, skin tone, ZWJ (couple, rainbow flag), tag-flag normalisation; `normalize()` itself rejects a trailing newline or edge ZWJ (anchored `\A…\z`), while over HTTP Laravel's `TrimStrings` strips edge whitespace/ZWJ first, so such input lands as the plain emoji, never a second chip | Feature |
| TC-MSG-076 | 20-distinct cap → 422 `REACTION_LIMIT`; joining an existing emoji OK; replacing frees the slot | Feature |
| TC-MSG-077 | non-member 403, other room 404, deleted 404, system 422, former member cannot react but counts stay | Feature |
| TC-MSG-078 | expired secret room → 410 on API-237..239; active secret room allowed | Feature |
| TC-MSG-079 | API-239 lists reactors per emoji ordered by name with counts | Feature |
| TC-MSG-080 | ordering count DESC then emoji ASC | Feature |
| TC-MSG-081 | deleted message → `reactions:[]`; send/edit/pins responses carry the viewer overlay | Feature |
| TC-MSG-082 | history page loads reactions with a fixed number of queries | Feature |
| TC-MSG-083 | unauthenticated 401; non-ULID route param 404 | Feature |
| TC-MSG-084 | API-241 validation (scheme, userinfo, port, length, non-URL) → 422 `LINK_PREVIEW_INVALID` | Feature |
| TC-MSG-085 | API-241 refuses APP_URL / request host / `/board` / `/meet` / `/support` / `/join` URLs (422) | Feature |
| TC-MSG-086 | API-241 cache hit / miss / negative cache; one queued job per URL under concurrency (lock) | Feature |
| TC-MSG-087 | API-241 unauthenticated 401 | Feature |
| TC-MSG-088 | API-241 throttles (`link-preview`, uncached budget) | Feature |
| TC-MSG-089 | `link_preview.enabled=false` → `none`, nothing dispatched | Feature |
| TC-MSG-090 | URLs with a token-looking segment (≥ 32 chars / 64 hex) → `none`, never fetched | Feature |
| TC-MSG-091 | SafeUrlFetcher blocks every range (169.254.169.254, ::1, ::ffff:127.0.0.1, 100.64.0.1, RFC1918, decimal/hex/octal literals) | Unit |
| TC-MSG-092 | mixed A (public) + AAAA (private) answer rejected; unresolvable fails closed | Unit |
| TC-MSG-093 | redirect to a private host blocked on hop 2; cap 3; https→http downgrade blocked | Unit |
| TC-MSG-094 | DNS rebinding: the connection is pinned to the validated IP (CURLOPT_RESOLVE), no second resolution | Unit |
| TC-MSG-095 | 512 KB cap, content-type allowlist, timeouts, decoded-size cap | Unit |
| TC-MSG-096 | OG parser: HTML stays text, fields truncated, entity expansion (XXE / billion laughs) harmless | Unit |
| TC-MSG-097 | image: svg / non-image magic bytes / oversize rejected; re-encoded WebP stored; viewers never load third-party images | Unit |
| TC-MSG-098 | `FetchLinkPreview` job: success / none / stale-pending recovery / image failure still `ready` | Feature |
| TC-MEET-CARD-001 | `GET /public-meetings/{code}` shape stays `{title, expires_at, capacity, identity}` (guards future leaks) | Feature |
| TC-CORE-REACT-001 | `toggleReaction` add / replace / remove, ordering | Vitest |
| TC-CORE-REACT-002 | `applyReactionsChanged` merges counts, `my_reaction` only for own actor, ignores unknown/deleted; edits keep reactions; `markDeleted` clears | Vitest |
| TC-CORE-REACT-003 | `reactToMessage` optimistic + pending guard against stale pages/events + reconcile + rollback + remove via clear + counts refetch when a withheld event differs from the response (own echo → none; other actor or out-of-order echo → one; failed request → one); `canonicalReactionEmoji` mirrors the server (lone BMP symbol + VS16, keycap VS16) and `reactToMessage` sends the canonical form so a second tap removes; a page requested before the response cannot overwrite the reconciled summary, a later page can — through `mergePage`/`add`/`fillDelivered` and `replace(…, fetchedAt)` alike; a counts refetch that raced a newer event, tap or page is dropped | Vitest |
| TC-CORE-REACT-004 | api-client `setReaction` PUT / `clearReaction` DELETE / `reactionUsers` GET: verb, path, body | Vitest |
| TC-CORE-REACT-005 | a send confirmed after the sender's reaction landed (message.created first, POST response older) keeps the newer summary: `Outbox` stamps `fetchedAt` before the request | Vitest |
| TC-CORE-PASTE-001..020 | `selectPastedImages` (a screenshot, a folder-copied file and browser "Copy image" attach; spreadsheet / plain + image / text only → text wins; whitespace-only plain ignored; non-image files and `string` items ignored; image + pdf → image only; MIME case-insensitive) and `pastedImageName` (generic `image.png` → `pasted-HHMMSS`, real names kept, same-second `-2`/`-3`, case-insensitive, zero-padded, MIME → extension, unknown MIME fallback, label short enough for a phone chip) | Vitest |
| TC-WEB-REACT-001..010 | web reactions UI (preset react / toggle / replace / custom emoji picker / realtime chip / who-reacted / media bubble / deleted / 320-390 overflow / keyboard / rollback; 004 touch sheet; 005 hover trigger + chips geometry at 700 and 1440; 006 trigger hidden ≤ 600 px, sheet path; 007 withheld-event refetch; 008 keyboard-only; 009 English labels; 010 picker pasted flag/keycap/skin-tone + Thai keyword search) — see `apps/web/e2e/ui/reactions.spec.ts` | Playwright |
| TC-WEB-PASTE-001..013 | web paste UI against a fixture with the full upload pipeline mocked (real Ctrl/Cmd+V of real clipboard payloads; a chip must reach `ready` and the ticket / storage PUT / complete / message POST are read back): screenshot → ready chip; send posts the attachment; folder-copied file keeps its name; "Copy image" and spreadsheet shapes; text-only unchanged; back-to-back and multi-image names distinct; paste outside the composer inert; non-image file and image + pdf; 390 px no overflow; at 390 and 320 px the two pasted labels are not clipped by the chip's ellipsis and differ | Playwright |
| TC-WEB-TSHARE-001..008 | FR-KAN-007 (Playwright, 390 + 1440, API mocked) — 001 drawer link + Copy (clipboard = `{origin}/board/{id}?ws={slug}`); 002 Share dialog lists rooms, search, sends exactly one `POST /rooms/{id}/messages` (URL + note), retry reuses `client_message_id`; 003 archived workspace disables Share; 004 error mappings; 005 deep link with another member workspace switches and opens the drawer; 006 non-member `ws` → no-access, NO ticket request; 007 missing ticket → "Ticket not found"; 008 logged-out deep link → login → same URL | Playwright |
| TC-WEB-LINK-001..012 | FR-MSG-013 (Playwright, API mocked) — 001 ticket card + click opens drawer; 002 mocked `board.changed` updates the lane < 2 s with one GET for N duplicate cards; 003 403/404/unknown-ws identical "unavailable", no title; 004 stale marker offline; 005 meeting live/ended/missing/503, Join opens a new tab; 006 `/support` & `/join` plain with zero requests; 007 external ready/pending→ready/none, internal URL never previewed; 008 edit drops card, delete shows none; 009 forwarded copy keeps card; 010 viewport-lazy hydration; 011 room list "Ticket"/"Meeting"; 012 no horizontal scroll 320/390/1440 + dark contrast ≥ 4.5 | Playwright |
| TC-WEB-PROFPOP-001 | FR-PROF-009 — group-room avatar is a button named `ดูโปรไฟล์: {name}`; opens dialog with name and @username | Playwright |
| TC-WEB-PROFPOP-002 | FR-PROF-009 — no trigger in a DM room or on own messages | Playwright |
| TC-WEB-PROFPOP-003 | FR-PROF-009 — presence/room role shown with roster, absent without | Playwright |
| TC-WEB-PROFPOP-004 | FR-PROF-009 — existing normal DM in the list: navigates, no `POST /rooms` | Playwright |
| TC-WEB-PROFPOP-005 | FR-PROF-009 — DM hidden by me (not in list): `POST /rooms` 200 then navigate | Playwright |
| TC-WEB-PROFPOP-006 | FR-PROF-009 — no DM: `POST /rooms` 201, navigate, rooms list invalidated | Playwright |
| TC-WEB-PROFPOP-007 | FR-PROF-009 — `404` -> "unavailable" state, DM button removed | Playwright |
| TC-WEB-PROFPOP-008 | FR-PROF-009 — `403` -> forbidden message, button re-enabled | Playwright |
| TC-WEB-PROFPOP-009 | FR-PROF-009 — network error -> message, retry works | Playwright |
| TC-WEB-PROFPOP-010 | FR-PROF-009 — double click / Enter+click sends exactly one POST | Playwright |
| TC-WEB-PROFPOP-011 | FR-PROF-009 — closing while in flight: no navigation afterwards | Playwright |
| TC-WEB-PROFPOP-012 | FR-PROF-009 — workspace switch / room change closes popup, in-flight result dropped | Playwright |
| TC-WEB-PROFPOP-013 | FR-PROF-009 — AI bot and null sender: no button, no popup | Playwright |
| TC-WEB-PROFPOP-014 | FR-PROF-009 — grouped follow-up row trigger not focusable; first row of a run is | Playwright |
| TC-WEB-PROFPOP-015 | FR-PROF-009 — 390/320px: 24px avatar visible, bottom sheet, no horizontal scroll | Playwright |
| TC-WEB-PROFPOP-016 | FR-PROF-009 — keyboard: Enter opens, Tab close -> Chat 1-1, Escape closes, focus returns to the avatar; outside click closes | Playwright |
| TC-WEB-PROFPOP-017 | FR-PROF-009 — GIF avatar paused under reduced motion | Playwright |
| TC-MOB-PROFPOP-001 | FR-PROF-009 — existing normal DM in cached list: navigate, no POST | Jest |
| TC-MOB-PROFPOP-002 | FR-PROF-009 — secret DM never reused: POST, refresh list, navigate | Jest |
| TC-MOB-PROFPOP-003 | FR-PROF-009 — room list cache miss still POSTs | Jest |
| TC-MOB-PROFPOP-004 | FR-PROF-009 — double tap sends exactly one POST | Jest |
| TC-MOB-PROFPOP-005 | FR-PROF-009 — dispose while in flight: no navigate, no state emitted | Jest |
| TC-MOB-PROFPOP-006 | FR-PROF-009 — workspace switch mid-flight drops the result | Jest |
| TC-MOB-PROFPOP-007 | FR-PROF-009 — 404/403/422 ROOM_DM_SELF/network/other map to unavailable/forbidden/self/network/generic, busy cleared | Jest |
| TC-MOB-PROFPOP-008 | FR-PROF-009 — 404/self hide the button; 403/network allow a working retry | Jest |
| TC-MOB-PROFPOP-009 | FR-PROF-009 — own profile: no button, no call | Jest |
| TC-MOB-PROFPOP-010 | FR-PROF-009 — room-list refresh failure does not block navigation | Jest |
| TC-MOB-PROFPOP-011 | FR-PROF-009 — room type: cache, else GET /rooms/{id}, else unknown (no trigger) | Jest |
| TC-MOB-PROFPOP-D01 | FR-PROF-009 — device-manual: avatar/name tap in a group opens the sheet; none in DM, on own messages, AI bot, system rows; long-press still opens actions; Chat 1-1 opens/creates DM and Back returns to the group | Manual (device) |

#### KAN (Kanban, ticket cards — FR-KAN-007 / FR-MSG-013)
| TC | ทดสอบ | ชนิด |
|---|---|---|
| TC-KAN-016 | API-240 slim payload: no description / comments / history / attachments | Feature |
| TC-KAN-017 | API-240 foreign-workspace ticket 404, non-member 403, unauthenticated 401 | Feature |
| TC-KAN-018 | API-240 archived-workspace behaviour equals `GET /board/tickets/{id}` | Feature |
| TC-KAN-019 | lane rename / move reflected; `board.changed` still dispatched; the card endpoint creates no default lanes | Feature |
| TC-KAN-020 | API-240 throttle `board-card` 240/min | Feature |

#### MEDIA
| TC | ทดสอบ | ชนิด |
|---|---|---|
| TC-MEDIA-001 | POST /uploads → 201 put_url, attachment pending, expires_at=+1h | Feature |
| TC-MEDIA-002 | size เกิน → 422 `MEDIA_TOO_LARGE` พร้อม max_bytes | Feature |
| TC-MEDIA-003 | `.exe` → 422 `MEDIA_TYPE_BLOCKED` (ตรวจ extension double `.pdf.exe`) | Feature |
| TC-MEDIA-004 | mime ไม่อยู่ใน allowed ของ kind → 422 | Feature |
| TC-MEDIA-005 | complete: size ไม่ตรง → 422 `MEDIA_SIZE_MISMATCH` + object ลบ | Feature |
| TC-MEDIA-006 | complete: sniff mime ≠ kind (png ที่จริงเป็น exe) → 422 `MEDIA_MIME_MISMATCH` | Feature |
| TC-MEDIA-007 | complete สำเร็จ → uploaded, ProcessAttachment queued | Feature |
| TC-MEDIA-008 | complete ซ้ำ → 200 | Feature |
| TC-MEDIA-009 | complete โดยคนอื่น → 404 | Feature |
| TC-MEDIA-010 | complete หลัง expires → 422 `MEDIA_UPLOAD_EXPIRED` | Feature |
| TC-MEDIA-011 | PurgeExpiredUploads ลบ pending เก่า | Feature (job) |
| TC-MEDIA-012 | quota ws เต็ม → 422 `MEDIA_QUOTA_EXCEEDED` | Feature |
| TC-MEDIA-013 | `ImageProcessor` ทำ thumb_sm ≤400px, thumb_md ≤1280px, webp | Unit (fixture images) |
| TC-MEDIA-014 | EXIF (GPS) ถูก strip, orientation applied | Unit |
| TC-MEDIA-015 | HEIC → jpeg ต้นฉบับเพิ่ม | Unit |
| TC-MEDIA-016 | GIF ไม่ resize original | Unit |
| TC-MEDIA-017 | ภาพเสีย → status=failed, `attachment.failed` | Feature |
| TC-MEDIA-018 | width/height บันทึก | Unit |
| TC-MEDIA-019 | `VideoProcessor` ffprobe duration/dimension | Unit (fixture mp4) |
| TC-MEDIA-020 | poster ที่ 1s, ถ้าวิดีโอ < 1s ใช้ frame 0 | Unit |
| TC-MEDIA-021 | codec ไม่ใช่ h264/aac → playable_web=false | Unit |
| TC-MEDIA-022 | ffmpeg fail → failed + retry 3 | Feature |
| TC-MEDIA-023 | ready → `attachment.ready` broadcast | Feature |
| TC-MEDIA-024 | signed URL หมดอายุ 1h, path ผูก ws | Unit |
| TC-MEDIA-025 | kind=file → Content-Disposition attachment + RFC 5987 filename ไทย | Feature |
| TC-MEDIA-026 | SVG → kind=file เสมอ | Feature |
| TC-MEDIA-027 | GET /attachments/{id} โดย non-member → 404 | Feature |
| TC-MEDIA-028 | Content-Type จาก DB ไม่ใช่ที่ client ส่ง | Feature |
| TC-MEDIA-029 | DeleteAttachment ลบ original+derived | Feature |
| TC-MEDIA-030 | MinIO error → retry 5 → log `media.delete_failed` | Feature |
| TC-MEDIA-031 | PurgeOrphanAttachments ไม่ลบ avatar ที่ใช้อยู่ | Feature |
| TC-MEDIA-032 | ลบข้อความ → ไฟล์ยังอยู่ 24h แล้วลบ | Feature |
| TC-MEDIA-033 | ClamAV พบ → failed + object ลบ + audit + แจ้ง uploader | Feature (mock clamd) |
| TC-MEDIA-034 | clamd down → attachment ready แต่ flag `scan=skipped` + alert | Feature |
| TC-MEDIA-035 | scan เฉพาะ kind=file | Feature |
| TC-MEDIA-036 | มี ffmpeg (full profile) → video ได้ duration/dimensions + webp poster (thumb_sm/thumb_md) | Feature |
| TC-MEDIA-037 | ไม่มี ffmpeg (lite) → video ready ทันที ไม่มี metadata/poster | Feature |
| TC-MEDIA-038 | ffmpeg probe ล้ม → video ยัง ready (best-effort ไม่ fail upload) | Feature |

#### READ
| TC | ทดสอบ | ชนิด |
|---|---|---|
| TC-READ-001 | POST read seq → last_read_seq, `room.read` broadcast, `workspace.unread_changed` | Feature |
| TC-READ-002 | seq ถอยหลัง → ไม่เปลี่ยน | Feature |
| TC-READ-003 | seq > last_seq → clamp | Feature |
| TC-READ-004 | non-member → 404 | Feature |
| TC-READ-005 | unread_count ใน response ถูกต้อง | Feature |
| TC-READ-006 | throttle: 20 req/วิ → ไม่ error แต่ broadcast รวม | Feature |
| TC-READ-007 | read-status group คืน count + รายชื่อ | Feature |
| TC-READ-008 | DM read-status คืนอีกฝ่ายเท่านั้น | Feature |
| TC-READ-009 | read-status ของ seq ที่ตัวเองไม่ได้ส่ง → อนุญาต | Feature |
| TC-READ-010 | คนที่ left ไม่นับ | Feature |
| TC-READ-011 | `UnreadCalculator` (unit): last_user_seq - last_read_seq, min 0 | Unit |
| TC-READ-012 | ห้อง muted ไม่นับใน workspace badge | Unit/Feature |
| TC-READ-013 | ส่งเองไม่เพิ่ม unread ตัวเอง | Feature |
| TC-READ-014 | member เข้าใหม่ unread=0 | Feature |

#### RT
| TC | ทดสอบ | ชนิด |
|---|---|---|
| TC-RT-001 | broadcasting/auth private-room member → 200 | Feature |
| TC-RT-002 | non-member → 403 | Feature |
| TC-RT-003 | private-user ของคนอื่น → 403 | Feature |
| TC-RT-004 | presence-workspace non-member → 403 | Feature |
| TC-RT-005 | token หมดอายุ → 401 | Feature |
| TC-RT-006 | ห้องที่ลบ → 403 | Feature |
| TC-RT-007 | heartbeat set Redis key TTL 60 | Feature |
| TC-RT-008 | FlushPresence เขียน last_seen_at | Feature (job) |
| TC-RT-009 | presence ใน `/members` = online เมื่อ key มี | Feature |
| TC-RT-010 | `POST /me/focus` set key TTL 30 | Feature |

#### NOTI
| TC | ทดสอบ | ชนิด |
|---|---|---|
| TC-NOTI-001 | PUT device สร้าง/อัปเดต token | Feature |
| TC-NOTI-002 | token เดิมของ user อื่น → ย้าย owner | Feature |
| TC-NOTI-003 | logout ลบ token ของ device | Feature |
| TC-NOTI-004 | platform ไม่ถูกต้อง → 422 | Feature |
| TC-NOTI-005 | `PushDecisionService`: sender → skip | Unit |
| TC-NOTI-006 | mode=none → skip | Unit |
| TC-NOTI-007 | muted_until อนาคต → skip; อดีต → ส่ง | Unit |
| TC-NOTI-008 | mode=mentions ไม่ถูก mention → skip; ถูก mention → ส่ง | Unit |
| TC-NOTI-009 | DND ในช่วง (รวมข้ามเที่ยงคืน, timezone ผู้ใช้) → skip | Unit |
| TC-NOTI-010 | focused_room ภายใน 30s → skip ทุก device ของ user; เกิน → ส่ง | Unit |
| TC-NOTI-011 | system message → ไม่มี job | Feature |
| TC-NOTI-012 | payload dm: title=sender, body=ข้อความ | Unit |
| TC-NOTI-013 | payload group: title=room, body="sender: ข้อความ" ตัด 120 | Unit |
| TC-NOTI-014 | preview_in_push=false → body="ข้อความใหม่" | Unit |
| TC-NOTI-015 | image message → body "📷 รูปภาพ" | Unit |
| TC-NOTI-016 | FCM UNREGISTERED → ลบ token | Feature (Http::fake) |
| TC-NOTI-017 | FCM 5xx → push_failed_count++ และ job retry; ครบ 5 → push_disabled_at | Feature |
| TC-NOTI-018 | job รันซ้ำ (message_id+device_id) → ไม่ส่งซ้ำ | Feature |
| TC-NOTI-019 | PUT room notifications mode/muted_until | Feature |
| TC-NOTI-020 | muted_until ต้องเป็นอนาคตหรือ null/`infinity` | Feature |
| TC-NOTI-021 | non-member → 404 | Feature |
| TC-NOTI-022 | PUT notification-settings validate เวลา | Feature |
| TC-NOTI-023 | badge = รวม unread ทุก ws ไม่นับ muted | Unit |
| TC-NOTI-024 | user deactivated → ไม่ส่ง | Unit |
| TC-NOTI-040 | FR-NOTI-008 — privacy_mode ปิดชื่อห้อง/ผู้ส่ง/ข้อความ: push title="Banana Chat", body ตาม kind ใน locale ผู้รับ (th/en) | Feature |
| TC-NOTI-041 | FR-NOTI-008 — image push / desktop popup → generic photo text | Feature |
| TC-NOTI-042 | FR-NOTI-008 — video push → generic video text | Feature |
| TC-NOTI-043 | FR-NOTI-008 — file push → generic file text | Feature |
| TC-NOTI-044 | FR-NOTI-008 — บรรทัด generic ครบ 6 kind × 2 locale; EVT-063 ringing (call) ไม่มีเนื้อหาและยังส่งแม้ privacy on | Feature |
| TC-NOTI-045 | FR-NOTI-008 — mention → มีการกล่าวถึงคุณ/You were mentioned; แถว feed mention ไม่มี snippet | Feature |
| TC-NOTI-046 | FR-NOTI-008 — อ่านค่าจากผู้รับ ไม่ใช่ผู้ส่ง (DEC-076) | Feature |
| TC-NOTI-047 | FR-NOTI-008 — JSON ของ FCM message ทั้งก้อน (web+native) ไม่มี substring ของเนื้อหา/ชื่อห้อง/ชื่อผู้ส่ง | Feature |
| TC-NOTI-048 | FR-NOTI-008 — ค่าเริ่มต้น (off) พฤติกรรมเดิมทุกอย่าง; preview_in_push=false ยังแสดง title และชื่อผู้ส่งหน้า body | Feature |
| TC-NOTI-049 | FR-NOTI-008 — API-072 PUT/GET round trip `privacy_mode` + โผล่ใน `GET /me` settings.notification | Feature |
| TC-NOTI-050 | FR-NOTI-008 — แถว feed added_to_room ไม่มี room_name เมื่อผู้ใช้เปิด privacy (สร้างขณะ flag on) | Feature |
| TC-AUTH-PRIVACY-001 | FR-NOTI-009 — cold start locks only with both mirror and session | Unit |
| TC-AUTH-PRIVACY-002 | FR-NOTI-009 — covers at hide and requires unlock on every return | Unit |
| TC-AUTH-PRIVACY-003 | FR-NOTI-009 — bfcache restore requires unlock even with an exemption | Unit |
| TC-AUTH-PRIVACY-004 | FR-NOTI-009 — picker exemption covers snapshots and is consumed on return | Unit |
| TC-AUTH-PRIVACY-005 | FR-NOTI-009 — suspension is capped and cannot be extended by repeated calls | Unit |
| TC-AUTH-PRIVACY-006 | FR-NOTI-009 — expired exemption locks on return even if timer was throttled | Unit |
| TC-AUTH-PRIVACY-007 | FR-NOTI-009 — untrusted/invalid requests and locked/hidden state cannot suspend | Unit |
| TC-AUTH-PRIVACY-008 | FR-NOTI-009 — authoritative disable and logout clear all lock and mirror state | Unit |
| TC-AUTH-PRIVACY-009 | FR-NOTI-009 — server enable locks and repeated refresh preserves unlock | Unit |
| TC-AUTH-PRIVACY-010 | FR-NOTI-009 — picker completion without hide cancels the unused exemption | Unit |
| TC-AUTH-PRIVACY-011 | FR-NOTI-009 — cancelling while hidden fails closed | Unit |
| TC-WEB-PRIVACY-001 | FR-NOTI-009 — mirror accepts only the exact flag and never treats truthy strings as enabled | Unit |
| TC-WEB-PRIVACY-010 | FR-NOTI-009 — cold mirror covers before /me and reload paints no readable chat | Playwright |
| TC-WEB-PRIVACY-011 | FR-NOTI-009 — wrong password stays concealed, correct password keeps draft, every return relocks | Playwright |
| TC-WEB-PRIVACY-012 | FR-NOTI-009 — stale successful verification after hide cannot unlock | Playwright |
| TC-WEB-PRIVACY-013 | FR-NOTI-009 — rate limit and network errors retain keyboard-accessible lock | Playwright |
| TC-WEB-PRIVACY-014 | FR-NOTI-009 — sign out removes privacy mirror and session | Playwright |
| TC-WEB-PRIVACY-015 | FR-NOTI-009 — toggle saves PUT, mirrors flag and rolls back failed disable | Playwright |
| TC-WEB-PRIVACY-017 | FR-NOTI-009 — body portals and late native dialogs cannot obscure or expose the lock | Playwright |
| TC-WEB-PRIVACY-018 | FR-NOTI-009 — authoritative remote disable on visibility refresh clears lock and mirror | Playwright |
| TC-WEB-PRIVACY-019 | FR-NOTI-009 — trusted attachment picker cancellation consumes exemption without hide | Playwright |
| TC-WEB-PRIVACY-020 | FR-NOTI-009 — untrusted synthetic attachment click cannot create an exemption | Playwright |
| TC-WEB-PRIVACY-016 | FR-NOTI-009 — 360/1280px light/dark lock screenshots, viewport and keyboard-height fit | Playwright |
| TC-WEB-PRIVACY-021 | FR-NOTI-009 — stale false GET cannot undo a cross-tab enable | Unit + Playwright |
| TC-WEB-PRIVACY-022 | FR-NOTI-009 — remote enable masks popups without interrupting typing and locks on return | Unit + Playwright |
| TC-WEB-AVATAR-001 | FR-PROF-006 — account menu opens an accessible editor that starts empty and closes back to the trigger | Playwright |
| TC-WEB-AVATAR-002 | FR-PROF-006 — still cropped (drag, keys, zoom) to a square webp, saved via upload → PUT → complete → PATCH /me | Playwright |
| TC-WEB-AVATAR-003 | FR-PROF-006 — GIF skips the canvas: animated preview, centre-crop hint, original bytes uploaded unchanged | Playwright |
| TC-WEB-AVATAR-004 | FR-PROF-006 — animated avatar plays; reduced motion shows the static thumb | Playwright |
| TC-WEB-AVATAR-005 | FR-PROF-006 — wrong type, too large, undecodable, AVATAR_INVALID, MEDIA_TOO_LARGE and network failures are human errors; dialog stays usable | Playwright |
| TC-WEB-AVATAR-006 | FR-PROF-006 — remove photo asks first, PATCHes null, falls back to initials | Playwright |
| TC-WEB-AVATAR-007 | FR-PROF-006 — broken image falls back to initials with no layout shift | Playwright |
| TC-WEB-AVATAR-008 | FR-PROF-006 / EVT-087 — peers' photos on messages; workspace user.updated re-stamps every loaded row; EVT-086 refreshes own trigger | Playwright |
| TC-WEB-AVATAR-009 | FR-PROF-006 — paste and drop open the editor; processing is awaited before PATCH | Playwright |
| TC-WEB-AVATAR-010 | FR-PROF-006 — 360/1280 px light+dark screenshots; photos are true circles, dialog fits, no horizontal scroll, controls ≥44 px | Playwright |
| TC-WEB-CALLAVATAR-001 | FR-PROF-007 — camera-off grid at 360/1280 px: GIF, still, guest and broken photo are square circles centred in and inside their tiles, name under the photo, no horizontal scroll (paginated grid walked on phones) | Playwright |
| TC-WEB-CALLAVATAR-002 | FR-PROF-007 / FR-CALL-007 — focus picker stages a participant; stage and 85 px thumbnails keep centred circles; Automatic view restores the grid | Playwright |
| TC-WEB-CALLAVATAR-003 | FR-PROF-007 — reduced motion shows the md still instead of the GIF | Playwright |
| TC-WEB-CALLAVATAR-004 | FR-PROF-007 — speaking = ring around the photo; LiveKit's tile-edge indicator suppressed on camera-off tiles | Playwright |
| TC-WEB-CALLAVATAR-005 | FR-PROF-007 — `ParticipantMetadataChanged` re-renders the photo; unsafe URLs fall back to initials | Playwright |
| TC-WEB-CALLAVATAR-006 | FR-PROF-007 — a live camera tile keeps LiveKit `<video>` and shows no photo | Playwright |
| TC-WEB-CALLAVATAR-007 | FR-PROF-007 — voice-call tiles use the same photo layout at 360 px | Playwright |
| TC-WEB-CALLAVATAR-008 | FR-PROF-007 — incoming banner shows `caller_avatar` (GIF) at 360/1280 px; buttons and name fit the banner | Playwright |
| TC-WEB-CALLAVATAR-009 | FR-PROF-007 — null `caller_avatar` → initials; DM call header shows `peer_avatar` | Playwright |
| TC-WEB-CALLAVATAR-010 | FR-PROF-007 — group call header keeps the plain title (no photo) | Playwright |
| TC-WEB-ROOMAVATAR-001 | FR-PROF-008/DEC-092 — owner, admin and plain member all see the menu item + header photo button; `who_can_edit_info=admins` hides them from a member only; DMs never | Playwright |
| TC-WEB-ROOMAVATAR-002 | FR-PROF-008 — still: crop → upload → PATCH; header + list update; focus returns | Playwright |
| TC-WEB-ROOMAVATAR-003 | FR-PROF-008 — GIF uploaded byte-identical (no canvas), animated in header; reduced motion → still | Playwright |
| TC-WEB-ROOMAVATAR-004 | FR-PROF-008 — remove asks first, PATCH null, initials fallback | Playwright |
| TC-WEB-ROOMAVATAR-005 | FR-PROF-008 — wrong type, >5 MB, network, `AVATAR_INVALID`, 403 messages | Playwright |
| TC-WEB-ROOMAVATAR-006 | FR-PROF-008 — second member sees the change live via `room.updated` and the system message | Playwright |
| TC-WEB-ROOMAVATAR-007 | FR-PROF-008 — keyboard: menu, dialog, Escape, header button Enter/Space | Playwright |
| TC-WEB-ROOMAVATAR-008 | FR-PROF-008 — English copy + system message wording | Playwright |
| TC-WEB-ROOMAVATAR-009 | FR-PROF-008 — forward dialog shows the group photo | Playwright |
| TC-WEB-ROOMAVATAR-010 | FR-PROF-008 — geometry at 360/1280 px, light and dark | Playwright |
| TC-WEB-ROOMRENAME-001 | FR-ROOM-007/DEC-092 — member renames: prefilled + selected, Save needs a change, trimmed PATCH, header + list follow, focus returns | Playwright |
| TC-WEB-ROOMRENAME-002 | FR-ROOM-007 — empty or unchanged name keeps Save disabled (Enter does nothing); Escape cancels with no PATCH | Playwright |
| TC-WEB-ROOMRENAME-003 | FR-ROOM-007 — 100-char ceiling; 403 and 500 become human errors, dialog stays usable and retry succeeds | Playwright |
| TC-WEB-ROOMRENAME-004 | FR-ROOM-007/DEC-092 — `who_can_edit_info=admins` hides Rename from members, keeps it for admins; DMs never | Playwright |
| TC-WEB-ROOMRENAME-005 | FR-ROOM-007/DEC-092 — another member sees the new name live (`room_renamed` + `room.updated`) in header, list and timeline | Playwright |
| TC-WEB-ROOMRENAME-006 | FR-ROOM-007 — English copy; keyboard-only open and save | Playwright |
| TC-WEB-ROOMRENAME-007 | FR-ROOM-007 — dialog fits 360 and 1280 px, 44 px controls | Playwright |
| TC-WEB-ADDMEM-001 | FR-ROOM-004/DEC-096 — menu item: any member by default; `who_can_add_members=admins` hides it from members, not admins; DMs never | Playwright |
| TC-WEB-ADDMEM-002 | FR-ROOM-004/DEC-096 — type-to-search narrows via server `q` + `room_id`; people already inside are disabled with a badge | Playwright |
| TC-WEB-ADDMEM-003 | FR-ROOM-004/DEC-096 — multi-select survives a new search, POST sends exactly the picked ids, dialog closes with a status, focus returns | Playwright |
| TC-WEB-ADDMEM-004 | FR-ROOM-004/DEC-096 — ROOM_FULL / 403 errors keep dialog + selection; retry succeeds | Playwright |
| TC-WEB-ADDMEM-005 | FR-ROOM-004/DEC-096 — list load error retryable, "load more" pages the directory, Escape closes | Playwright |
| TC-WEB-ADDMEM-006 | FR-ROOM-004/DEC-096 — 100-per-request cap disables every other checkbox with a note | Playwright |
| TC-WEB-ADDMEM-007 | FR-ROOM-004/DEC-096 — dialog fits 390×844, 360×740, 320×568, 844×390, 390×380 (keyboard) and 1280×800; no horizontal scroll; footer buttons ≥44px; screenshots | Playwright |
| TC-WEB-ADDMEM-008 | FR-ROOM-004/DEC-097 — timeline reads "{actor} added {name, name}"; actor omitted; id-only legacy rows show a count | Playwright |
| TC-WEB-WSINFO-001 | FR-WS-004/DEC-093 — owner, admin และ system admin เห็นเมนูเปลี่ยนชื่อ/รูป workspace; member ธรรมดาไม่เห็น | Playwright |
| TC-WEB-WSINFO-002 | FR-WS-004 — rename PATCH `{name}` พร้อม `X-Workspace-Id`; แถบข้างและ title แท็บเปลี่ยนโดยไม่ reload/นำทาง; focus กลับ | Playwright |
| TC-WEB-WSINFO-003 | FR-WS-004 — Save ปิดอยู่เมื่อชื่อเดิม/ว่าง และไม่ยิง PATCH | Playwright |
| TC-WEB-WSINFO-004 | FR-WS-004 — 403 `WS_FORBIDDEN` แสดงข้อความ ชื่อไม่เปลี่ยน dialog ยังใช้ได้ | Playwright |
| TC-WEB-WSINFO-005 | FR-WS-004 — อัปโหลด `kind=avatar` → PATCH id → แถบข้างแสดงรูป; ลบต้องยืนยัน → PATCH null → กลับเป็นตัวอักษร | Playwright |
| TC-WEB-WSINFO-006 | FR-WS-004 — 403 ตอนบันทึกรูปแสดง error รูปเดิมคงอยู่ | Playwright |
| TC-WEB-WSINFO-007 | FR-WS-004 — ข้อความภาษาอังกฤษ | Playwright |
| TC-WEB-WSINFO-008 | FR-WS-004 — dialog พอดีที่ 360/1280 px, ปุ่ม ≥44 px | Playwright |
| TC-WEB-WSINFO-009 | FR-WS-004 — ไอคอน workspace เป็นสี่เหลี่ยมจัตุรัส รูปเต็มกรอบไม่บิดเบี้ยว | Playwright |
| TC-WEB-CALLMSG-001 | FR-CALL-010 — live card: caller, kind, participant count; Join joins that call | Playwright |
| TC-WEB-CALLMSG-002 | FR-CALL-010 — ended card: "Call ended", no Join; voice wording | Playwright |
| TC-WEB-CALLMSG-003 | FR-CALL-010 — card flips live → ended without reload | Playwright |
| TC-WEB-CALLMSG-004 | FR-CALL-010 — a newer call in the same room does not light up an old card | Playwright |
| TC-WEB-CALLMSG-005 | FR-CALL-010 — keyboard: Join focusable, Enter joins | Playwright |
| TC-WEB-CALLMSG-006 | FR-CALL-010 — English copy; calls disabled → no button | Playwright |
| TC-WEB-CALLMSG-007 | FR-CALL-010 — layout at 360/1280 px | Playwright |
| TC-WEB-PRIVACY-023 | FR-NOTI-009 — settings toggle fits 360/1280 px light+dark, knob stays inside the track in both states | Playwright |
| TC-NOTI-051 | FR-NOTI-008 — NotificationAlert kind mapping matches photo/mention presentation | Feature |
| TC-NOTI-052 | FR-NOTI-008 — privacy changes broadcast user.updated only when the value changes | Feature |
| TC-NOTI-053 | FR-NOTI-008 — public-chat push masks customer name and message text | Feature |
| TC-NOTI-054 | FR-NOTI-010 — a new DM call queues the ring for the callee only; muted / sound-off callees and group calls get none | Feature |
| TC-NOTI-055 | FR-NOTI-010 — a ring tick sends the web message: tag, renotify, requireInteraction, vibrate, TTL 60, Urgency high, room link, no badge | Feature |
| TC-NOTI-056 | FR-NOTI-010 — the ring repeats every 10 s and stops after the sixth tick | Feature |
| TC-NOTI-057 | FR-NOTI-010 — ended / connected / callee-joined / past-60 s / removed callee → no push, no re-queue | Feature |
| TC-NOTI-058 | FR-NOTI-010 — no deliverable device → nothing sent and the loop is not re-queued | Feature |
| TC-NOTI-059 | FR-NOTI-010/008 — privacy mode masks title/body and no caller name is serialized; body follows the recipient locale | Feature |
| TC-NOTI-060 | FR-NOTI-010 — native device: android high priority + ttl 60s, apns-expiration, no badge | Feature |
| TC-NOTI-061 | FR-NOTI-010 — a retried tick does not double-ring; one failing device does not block the others | Feature |
| TC-NOTI-062 | FR-NOTI-010 — unanswered end / starter leave queues the quiet missed-call that replaces the ring (same tag), once, only if a ring went out | Feature |
| TC-NOTI-063 | FR-NOTI-010 — no missed-call after callee decline, callee answer, a connected call, or when no ring was pushed | Feature |
| TC-NOTI-064 | FR-NOTI-001/DEC-103 — a device id owned by another user → `403 DEVICE_FORBIDDEN` and the owner's row (user, token, provider) is untouched | Feature |
| TC-NOTI-065 | FR-NOTI-001/DEC-103 — same user re-registering the same push token under a new device id moves the token (one row per token), no unique-violation 500 | Feature |

#### CALL
| TC | ทดสอบ | ชนิด |
|---|---|---|
| TC-CALL-020 | `call.max_participants=2` → group call ใหม่เก็บ snapshot `capacity=2`, `CreateRoom` ส่ง `max_participants=2`, คนที่ 3 join → 409 | Feature |
| TC-CALL-021 | dm คงที่ 2 แม้ตั้งค่าเป็น 50 — snapshot=2, `CreateRoom` 2, คนที่ 3 join → 409 (admission เป็นตัวกั้น ไม่ใช่จำนวนสมาชิก) | Feature |
| TC-CALL-022 | เปลี่ยนค่าระหว่าง call ที่ active → snapshot เดิมไม่ขยับ, ไม่มี `CreateRoom` ด้วยค่าใหม่, ไม่มีใครหลุด; call ถัดไปในห้องเดิมได้ค่าใหม่ครบทั้ง snapshot/admission/SFU | Feature |
| TC-CALL-023 | meeting link snapshot capacity ตอนสร้าง — lobby คืนค่า snapshot, เปลี่ยนค่าทีหลังไม่ขยายลิงก์เดิม, ลิงก์ใหม่ได้ค่าใหม่ | Feature |
| TC-CALL-024 | Admin → Settings มี `call.max_participants` (default 8, range 2–50, helper ระบุว่ามีผลเฉพาะ call/link ใหม่); ค่าที่เล็ดลอด validation ถูก clamp เป็น 2/50 | Feature |
| TC-CALL-040 | FR-CALL-009/DEC-086 — join token ของ participant ใช้ `calls.token_ttl` (ทดสอบ 3600) ส่วน token ของ admin/Twirp (`request()`) ยัง 60s | Feature |
| TC-CALL-041 | FR-CALL-009/DEC-086 — `authorize-media` ยอมรับ token อายุ 2 นาทีที่ยังไม่พ้น ttl (204), พ้น ttl → 401, และ participant ที่ถูก `left_at` → 403 แม้ token ยังไม่หมดอายุ | Feature |
| TC-CALL-042 | FR-CALL-009/DEC-086 — หน่วย (chat-core): จำแนก DisconnectReason (เหตุปลายทาง leave / เหตุชั่วคราว rejoin), ตาราง backoff 1s→2s→4s→8s cap และยอมแพ้หลังครบ 6 ครั้ง (`isMobileBrowser` ถูกลบตาม DEC-094) | Unit |
| TC-CALL-043 | FR-PROF-007/DEC-089 — call join token `metadata` = `{"avatar":{sm,md,animated}}` for a member with a photo, `{"avatar":null}` without; GIF animated non-null; avatar URL expiry >= token exp | Feature |
| TC-CALL-044 | FR-PROF-007 — call object `caller_avatar` + DM `peer_avatar` from the viewer's side; `peer_avatar` null in group rooms | Feature |
| TC-CALL-045 | FR-PROF-007 — GET /calls loads avatars in one batch (no N+1) | Feature |
| TC-CALL-046 | FR-CALL-010/DEC-091 — a new call posts exactly one `call_started` (ids only); repeat start posts none; `message.created` + `room.activity` dispatched | Feature |
| TC-CALL-047 | FR-CALL-010 — `call_started` in history with sender; room list preview `📹 เริ่มวิดีโอคอล`; no NotifyMessage | Feature |
| TC-CALL-048 | FR-CALL-010 — failed start (media down) leaves no call and no orphan message | Feature |
| TC-CALL-049 | FR-CALL-008/009/DEC-094 — หน่วย (chat-core): `shouldPlayViaMediaElement` — context `running` → กราฟเล่นเสียง (element ถูก mute); `interrupted`/`suspended`/`closed` → element เล่นเอง | Unit |
| TC-CALL-050 | FR-CALL-008/009/DEC-094 — Playwright (harness `call-audio.html`: AudioContext จริง + RemoteAudioTrack จริง): context running → element mute ต่อเนื่อง; suspend → unmute volume 1; resume → mute กลับ; element ที่ attach ทีหลังขณะ suspend ถูก unmute; unmount แล้วหยุด sync | UI |
| TC-MEET-012 | FR-PROF-007 — public meeting join token metadata: member photo object, member without photo and guest `{"avatar":null}` | Feature |
| TC-MEET-013 | FR-MEET-001/DEC-112 — creation accepts `expires_in_hours: null` for a permanent link (`expires_at` null); absent key keeps the 168h default; invalid hours (0, 169, non-integer) → 422 | Feature |
| TC-MEET-014 | FR-MEET-001/DEC-112 — a permanent meeting stays joinable a year later; `ReconcileMeetings` leaves null-expiry meetings alone (no end, no room restore) | Feature |
| TC-MEET-015 | FR-MEET-001/DEC-112 — owner changes expiry via PUT: convert to permanent (null), shorten (integer), revive an expired meeting; ended → 409, other user → 404, missing/invalid → 422 | Feature |
| TC-MEET-016 | FR-MEET-001/DEC-112 — permanent meetings report `expires_at: null` (key present, nullable) in list/create summaries and the lobby | Feature |

#### SRCH
| TC | ทดสอบ | ชนิด |
|---|---|---|
| TC-SRCH-001 | ค้นอังกฤษ FTS เจอ | Feature |
| TC-SRCH-002 | ค้นไทย (trgm) "ประชุม" เจอ "นัดประชุมพรุ่งนี้" | Feature |
| TC-SRCH-003 | ไม่เจอข้อความห้องที่ไม่ได้อยู่ / ห้องลบ / ข้อความลบ | Feature |
| TC-SRCH-004 | filter room_id/sender_id/from/to/type | Feature |
| TC-SRCH-005 | highlight ไม่ทำลาย escape | Feature |
| TC-SRCH-006 | q < 2 ตัว → 422 | Feature |
| TC-SRCH-007 | cursor pagination stable | Feature |
| TC-SRCH-008 | ไม่ข้าม ws | Feature |
| TC-SRCH-009 | files ค้น original_name ไทย/อังกฤษ | Feature |
| TC-SRCH-010 | kind filter | Feature |
| TC-SRCH-011 | ไฟล์ของข้อความที่ลบไม่ขึ้น | Feature |
| TC-SRCH-012 | room media tab = files?room_id | Feature |

#### ADM
| TC | ทดสอบ | ชนิด |
|---|---|---|
| TC-ADM-001 | non-system-admin เข้า /admin → 403 | Feature |
| TC-ADM-002 | IP นอก allowlist → 403 | Feature |
| TC-ADM-003 | idle 30 นาที → logout | Feature |
| TC-ADM-004 | admin session แยกจาก API token | Feature |
| TC-ADM-005 | สร้าง user → must_change_password, audit, temp password ไม่ถูกเก็บ | Feature (Livewire) |
| TC-ADM-006 | username ซ้ำ/format ผิด → validation | Feature |
| TC-ADM-007 | สร้างพร้อม assign 2 ws | Feature |
| TC-ADM-008 | CSV import 100 แถว valid + 3 invalid → report | Feature |
| TC-ADM-009 | temp password ผ่าน policy | Unit |
| TC-ADM-010 | user ใหม่ได้ `workspace.member_added` | Feature |
| TC-ADM-011 | suspend → sessions revoked ทันที, login 403 | Feature |
| TC-ADM-012 | unsuspend → login ได้ | Feature |
| TC-ADM-013 | deactivate → ถอดทุก ws, system msg ทุกห้อง, tokens ลบ, `user.status_changed` | Feature |
| TC-ADM-014 | deactivate owner ห้อง → owner โอนอัตโนมัติ | Feature |
| TC-ADM-015 | ข้อความเก่าของ deactivated ยังแสดง sender | Feature |
| TC-ADM-016 | แก้ username → audit old/new | Feature |
| TC-ADM-017 | ตั้ง is_system_admin → audit | Feature |
| TC-ADM-018 | reactivate (P1) → status active ไม่มี ws | Feature |
| TC-ADM-019 | reset password → temp, must_change, sessions revoked | Feature |
| TC-ADM-020 | unlock → locked_until null | Feature |
| TC-ADM-021 | reset ไม่เปิดเผยรหัสเก่า | Feature |
| TC-ADM-022 | audit `user.password_reset` | Feature |
| TC-ADM-023 | สร้าง ws slug unique | Feature |
| TC-ADM-024 | archive ws → member เข้า API 403 `WS_ARCHIVED` | Feature |
| TC-ADM-025 | assign role owner/admin/member | Feature |
| TC-ADM-026 | assign ซ้ำ → idempotent | Feature |
| TC-ADM-027 | assign คน removed กลับมา → status active, joined_at ใหม่ | Feature |
| TC-ADM-028 | retention days validate ≥ 1 หรือ null | Feature |
| TC-ADM-029 | stats member/message/storage ถูกต้อง | Feature |
| TC-ADM-030 | audit ทุก action | Feature |
| TC-ADM-031 | ถอดจาก ws → status removed, ถอดทุกห้อง | Feature |
| TC-ADM-032 | owner ห้อง → โอนให้ admin เก่าสุด | Feature |
| TC-ADM-033 | ไม่มี admin → member เก่าสุด | Feature |
| TC-ADM-034 | ห้องเหลือ 0 → soft delete | Feature |
| TC-ADM-035 | DM read-only สำหรับอีกฝ่าย (ส่ง → 403 `ROOM_NOT_MEMBER`) | Feature |
| TC-ADM-036 | sessions ของ user revoked | Feature |
| TC-ADM-037 | admin ดูข้อความห้อง → audit `admin.room_viewed` | Feature |
| TC-ADM-038 | admin ลบข้อความ → reason moderator | Feature |
| TC-ADM-039 | export ห้อง JSON ครบ + attachments list | Feature |
| TC-ADM-040 | edit history แสดง previous_body | Feature |
| TC-ADM-041 | admin ลบห้อง → เหมือน owner | Feature |
| TC-ADM-042 | ค้นหาห้องด้วยชื่อ/สมาชิก | Feature |
| TC-ADM-043 | audit viewer filter actor/action/date | Feature |
| TC-ADM-044 | export CSV | Feature |
| TC-ADM-045 | ไม่มีปุ่ม delete / DELETE route → 405 | Feature |
| TC-ADM-046 | audit row เก็บ ip, request_id | Feature |
| TC-ADM-047 | settings แก้ค่า → cache invalidate ภายใน 60s | Feature |
| TC-ADM-048 | ค่า out of range → validation | Feature |
| TC-ADM-049 | audit `settings.updated` old/new | Feature |
| TC-ADM-050 | `Settings::get()` fallback default | Unit |
| TC-ADM-051 | storage dashboard ตัวเลขตรง sum(size_bytes) | Feature |
| TC-ADM-052 | quota 80% → alert record | Feature |
| TC-ADM-053 | re-run purge job ปุ่ม dispatch | Feature |
| TC-ADM-054 | restore ห้องใน 30 วัน → deleted_at null, `room.created` | Feature |
| TC-ADM-055 | restore หลัง purge → error | Feature |
| TC-ADM-056 | restore audit | Feature |
| TC-ADM-057 | AI Provider resource: สร้างด้วยฟิลด์ตาม FR-AI-011, key ถูก encrypt, last4 | Feature (Livewire) |
| TC-ADM-058 | key ไม่ถูกส่งกลับใน form state/response | Feature |
| TC-ADM-059 | base_url validation: https, ตัด `/`, ตัด `/chat/completions` พร้อม notice | Unit |
| TC-ADM-060 | model_source=custom ต้องมี model text; =list ต้องเลือกจาก dropdown | Feature |
| TC-ADM-061 | ปุ่ม Test connection แสดง ok/latency/error และบันทึก last_test_* | Feature (Http::fake) |
| TC-ADM-062 | ปุ่มโหลดรายการโมเดลเติม options | Feature |
| TC-ADM-063 | window_size range + hint glm-5.2 | Feature |
| TC-ADM-064 | ตั้ง default → อันเดิมถูกปลด (มีได้ 1) | Feature |
| TC-ADM-065 | เปลี่ยน key → audit `ai.provider.key_rotated` ไม่มีค่า key ใน context | Feature |
| TC-ADM-066 | usage dashboard ตัวเลขตรง ai_usage_daily; conversation content ไม่แสดงเมื่อ review ปิด | Feature |

#### AI
| TC | ทดสอบ | ชนิด |
|---|---|---|
| TC-AI-001 | `/ai/status` คืน enabled/configured/limits/usage_today ถูกต้อง, ไม่มี api_key | Feature |
| TC-AI-002 | `ai.enabled=false` → 403 `AI_DISABLED` ทุก endpoint `[ai]` | Feature |
| TC-AI-003 | ws ไม่อยู่ใน allowed → 403 `AI_WORKSPACE_NOT_ALLOWED`; NULL = ทุก ws ผ่าน | Feature |
| TC-AI-004 | ไม่มี provider default → 503 `AI_PROVIDER_NOT_CONFIGURED` | Feature |
| TC-AI-005 | list conversations ของตนเท่านั้น เรียง last_message_at desc, archived filter | Feature |
| TC-AI-006 | ยังไม่ consent → 403 `AI_CONSENT_REQUIRED` ที่ POST message; status/consent ผ่าน | Feature |
| TC-AI-007 | สร้าง conversation → 201, title null | Feature |
| TC-AI-008 | PATCH title → title_source=user; 101 ตัว → 422 | Feature |
| TC-AI-009 | archive/unarchive | Feature |
| TC-AI-010 | DELETE → soft, purge_after +30d, `ai.conversation.deleted` | Feature |
| TC-AI-011 | conversation ของคนอื่น GET/PATCH/DELETE → 404 | Feature |
| TC-AI-012 | PurgeDeletedAiConversations ลบ messages; memories คงอยู่ | Feature (job) |
| TC-AI-013 | conversation เห็นชุดเดียวกันไม่ว่า header ws ใด (ที่ allowed) | Feature |
| TC-AI-014 | POST message → 202, user msg completed seq n, assistant pending seq n+1, job queued บน `ai` | Feature |
| TC-AI-015 | client_message_id ซ้ำ → 200 pair เดิม ไม่ queue ซ้ำ | Feature |
| TC-AI-016 | content ว่าง/เกิน max chars → 422 | Feature |
| TC-AI-017 | มี generation ค้าง → 409 `AI_GENERATION_IN_PROGRESS` | Feature |
| TC-AI-018 | concurrent > max_concurrent_per_user (คนละ conversation) → 429 | Feature |
| TC-AI-019 | job: status streaming + `ai.message.started` broadcast | Feature (Http::fake stream) |
| TC-AI-020 | job: SSE 3 chunks → delta events index 0,1,2 ตามลำดับ, Redis buffer ครบ | Feature |
| TC-AI-021 | job: flush ตาม interval/40 chars (fake clock) | Unit `DeltaBatcher` |
| TC-AI-022 | job: จบ → content, tokens จาก usage, finish_reason, `ai.message.completed`, conversation stats, usage_daily | Feature |
| TC-AI-023 | job: provider ไม่ส่ง usage → tokens_source=estimated | Feature |
| TC-AI-024 | job: provider 500 → retry 2 → failed `AI_PROVIDER_ERROR`, `ai.message.failed` | Feature |
| TC-AI-025 | job: provider 429 → backoff 2/4/8 แล้ว fail | Feature |
| TC-AI-026 | job: first token > timeout → `AI_PROVIDER_TIMEOUT` | Feature |
| TC-AI-027 | job: idle 60s กลาง stream → timeout, partial content เก็บ | Feature |
| TC-AI-028 | job: 401 จาก provider → failed + admin alert record | Feature |
| TC-AI-029 | GET /ai/messages/{id} ขณะ streaming → partial_content จาก Redis + last_index | Feature |
| TC-AI-030 | GET messages ซ่อน superseded, include_superseded=1 แสดง | Feature |
| TC-AI-031 | content ของ user/AI ไม่ปรากฏใน log (Log::spy) | Feature |
| TC-AI-032 | push `ai_completed` ส่งเมื่อไม่มี focus; focus ภายใน 30s → ไม่ส่ง | Feature |
| TC-AI-033 | cancel → flag set, job หยุดที่ delta ถัดไป, status cancelled, partial content, completed event | Feature |
| TC-AI-034 | cancel ข้อความที่จบแล้ว → 409 `AI_NOT_GENERATING` | Feature |
| TC-AI-035 | cancel ของคนอื่น → 404 | Feature |
| TC-AI-036 | หลัง cancel ส่งข้อความใหม่ได้ทันที | Feature |
| TC-AI-037 | `TokenEstimator` ไทยล้วน/อังกฤษล้วน/ผสม/โค้ด ค่าใกล้ fixture (±15%) | Unit |
| TC-AI-038 | `TokenEstimator` ใช้ token_ratio ปรับ | Unit |
| TC-AI-039 | `ContextBuilder` budget = window − max_out − 2% | Unit |
| TC-AI-040 | `ContextBuilder` ใส่ recent จากใหม่→เก่าจนเต็ม แล้วเรียงเก่า→ใหม่ | Unit |
| TC-AI-041 | `ContextBuilder` รวม summary block เมื่อมี summary และตัดที่ 20% | Unit |
| TC-AI-042 | `ContextBuilder` ข้าม messages failed/superseded, รวม cancelled | Unit |
| TC-AI-043 | `ContextBuilder` memory block ≤ inject_max_tokens และ ≤ inject_max รายการ | Unit |
| TC-AI-044 | user msg เดียว > 50% budget → 422 `AI_MESSAGE_TOO_LONG` | Feature |
| TC-AI-045 | หลัง completed tokens(recent) > trigger_ratio → CompactConversation queued (unique) | Feature |
| TC-AI-046 | CompactConversation: summary ใหม่รวมของเดิม, summary_up_to_seq = seq ของกึ่งกลาง, ใช้ memory_model | Feature |
| TC-AI-047 | หลัง compaction request ถัดไปไม่มีข้อความ ≤ summary_up_to_seq แต่มี summary | Feature |
| TC-AI-048 | provider 400 context_length → sync compaction → retry สำเร็จ | Feature |
| TC-AI-049 | retry แล้วยัง 400 → `AI_CONTEXT_OVERFLOW` | Feature |
| TC-AI-050 | 500 turns: ทุก request ที่จับได้ ≤ window_size (estimator) | Feature (loop) |
| TC-AI-051 | ExtractMemories queued หลัง completed เมื่อ enabled; unique+delay รวม 3 turns เป็น 1 job | Feature |
| TC-AI-052 | user.ai_memory_enabled=false → ไม่ queue, ไม่ inject | Feature |
| TC-AI-053 | `MemoryExtractionParser` JSON ถูก → add/update/delete | Unit |
| TC-AI-054 | parser: JSON ใน ``` fence → ผ่าน; JSON เสีย → retry 1 → ทิ้ง | Unit/Feature |
| TC-AI-055 | add content 301 ตัว → ตัด/ทิ้ง; category ไม่รู้จัก → other | Unit |
| TC-AI-056 | dedupe similarity ≥ 0.85 → update แทน add | Feature (pg_trgm) |
| TC-AI-057 | cap 200 → evict importance ต่ำสุด/เก่าสุด | Feature |
| TC-AI-058 | inject เลือก top 30 ตาม importance,last_used_at และอัปเดต last_used_at | Feature |
| TC-AI-059 | memory block format ถูกต้อง (th/en) | Unit |
| TC-AI-060 | prompt สกัดมีข้อห้าม (credentials/health/...) — snapshot test ของ prompt | Unit |
| TC-AI-061 | "จำไว้ว่า…" → force=true ใน prompt | Unit |
| TC-AI-062 | extraction tokens นับเข้า usage_daily.tokens_memory | Feature |
| TC-AI-063 | extraction ใช้ memory_model ถ้าตั้ง | Feature |
| TC-AI-064 | delete memory โดยผู้ใช้ → hard delete | Feature |
| TC-AI-065 | memory ของ user A ไม่ inject ให้ user B | Feature |
| TC-AI-066 | memory ข้าม ws: สร้างจาก ws A ถูก inject เมื่อคุยจาก ws B | Feature |
| TC-AI-067 | GET memories list + category filter | Feature |
| TC-AI-068 | POST memories (manual) source=user | Feature |
| TC-AI-069 | clear → ลบทั้งหมด | Feature |
| TC-AI-070 | PATCH /me ai_memory_enabled | Feature |
| TC-AI-071 | POST /ai/consent → ai_consented_at set, idempotent | Feature |
| TC-AI-072 | memory ของคนอื่น DELETE → 404 | Feature |
| TC-AI-073 | GenerateTitle หลัง turn แรก, title_source=auto, `ai.conversation.updated` | Feature |
| TC-AI-074 | title ที่ผู้ใช้ตั้ง → ไม่ auto อีก | Feature |
| TC-AI-075 | title trim quotes, ≤ 100 ตัว | Unit |
| TC-AI-076 | regenerate assistant ล่าสุด → ใหม่ parent เดิม, เก่า superseded | Feature |
| TC-AI-077 | regenerate ที่ไม่ใช่ล่าสุด → 422 | Feature |
| TC-AI-078 | PATCH user msg ล่าสุด → ทุกอย่างหลังนั้น superseded + generate ใหม่ | Feature |
| TC-AI-079 | PATCH user msg ที่ไม่ใช่ล่าสุด → 422 | Feature |
| TC-AI-080 | superseded ไม่ถูกใช้ใน ContextBuilder | Unit |
| TC-AI-081 | ครบ daily limit → 429 `AI_QUOTA_EXCEEDED` + resets_at (timezone ผู้ใช้) | Feature |
| TC-AI-082 | provider override limit | Feature |
| TC-AI-083 | ข้ามวัน (time travel) → reset | Feature |
| TC-AI-084 | failed generation ไม่นับ quota | Feature |
| TC-AI-085 | usage_daily แยกตาม ws ที่ active | Feature |
| TC-AI-086 | rate limit 20/min | Feature |
| TC-AI-087 | ws monthly token budget 80% → alert; เกิน → 429 (P1) | Feature |
| TC-AI-088 | `ai_usage_daily` upsert atomic ภายใต้ concurrency | Feature |
| TC-AI-089 | testConnection: `/models` 200 → ok + latency | Feature (Http::fake) |
| TC-AI-090 | `/models` 404 → fallback chat ping → ok | Feature |
| TC-AI-091 | 401 → error message มี "401", ไม่ throw | Feature |
| TC-AI-092 | DNS/connection error → "เชื่อมต่อไม่ได้" | Feature |
| TC-AI-093 | listModels parse `{data:[{id}]}` และเรียงชื่อ | Unit |
| TC-AI-094 | base_url http:// → validation error | Unit |
| TC-AI-095 | SA เรียก conversation ของ user ผ่าน admin โดย `admin_review_enabled=false` → 403 | Feature |
| TC-AI-096 | enabled=true → อ่านได้ + audit `admin.ai_conversation_viewed` | Feature |
| TC-AI-097 | `/ai/status` แจ้ง `admin_review_enabled` ให้ client แสดง banner | Feature |
| TC-AI-098 | deactivate user → conversations soft deleted | Feature |
| TC-AI-099 | PDPA export รวม AI conversations + memories | Feature |
| TC-AI-100 | ไม่มีข้อมูล room/messages ถูกใส่ใน AI request (assert request body) | Feature |
| TC-AI-101 | share → room message สร้าง, metadata.source.type=ai | Feature |
| TC-AI-102 | share เกิน max_length → แนบ .md | Feature |
| TC-AI-103 | share ไปห้องที่ไม่ใช่ member → 404 | Feature |
| TC-AI-104 | `SseParser` แยก event จาก stream ที่ตัดกลางบรรทัด | Unit |
| TC-AI-105 | `SseParser` รองรับ `\r\n`, comment lines, `[DONE]` | Unit |
| TC-AI-106 | `SseParser` chunk ที่ `choices[0].delta.content` ว่าง/ไม่มี → ข้าม | Unit |
| TC-AI-107 | `usage` ใน chunk สุดท้ายถูกอ่าน | Unit |
| TC-AI-108 | provider 400 เมื่อส่ง stream_options → retry โดยไม่ส่ง + บันทึก capabilities.include_usage=false | Feature |
| TC-AI-109 | request body ตรง schema (model, messages, stream, temperature, max_tokens) | Feature |
| TC-AI-110 | headers Authorization Bearer + extra_headers | Feature |
| TC-AI-111 | ห้าม request ไป host อื่นนอก base_url | Unit |
| TC-AI-112 | base_url resolve เป็น private IP → refuse เว้น env allow | Unit (mock resolver) |
| TC-AI-113 | api key decrypt ใช้ APP_KEY; เปลี่ยน APP_KEY → decrypt fail → error ชัดเจน | Unit |
| TC-AI-114 | 429 retry 3 ครั้ง backoff | Feature |
| TC-AI-115 | 5xx retry 2 ครั้ง | Feature |
| TC-AI-116 | non-stream `chat()` ใช้กับ compaction/extraction/title | Feature |
| TC-AI-117 | timeout config ใช้กับ first-token | Feature |
| TC-AI-118 | User-Agent header มี version | Feature |
| TC-AI-119 | search ค้น title/content ของตนเท่านั้น | Feature |
| TC-AI-120 | search ไม่เจอ conversation ที่ลบ | Feature |
| TC-AI-121 | search q < 2 → 422 | Feature |
| TC-AI-122 | `RollupAiUsage` รวม daily → monthly ต่อ (user, ws, month) | Feature |
| TC-AI-123 | rollup idempotent — รันซ้ำไม่ double count | Feature |
| TC-AI-124 | ws token budget ≥80% → audit `ai.token_budget_warning`, ≥100% → `ai.token_budget_exceeded` (dedup ต่อเดือน) | Feature |

#### SETUP (first-run installer)
| TC | ทดสอบ | ชนิด |
|---|---|---|
| TC-SETUP-001 | ยังไม่ติดตั้ง → ทุกหน้า redirect `/setup`, API 503 `SETUP_REQUIRED`; `/setup` + `/api/v1/health` ยังเข้าได้ | Feature |
| TC-SETUP-002 | `GET /setup/status` ตอบ requirements + defaults ครบ | Feature |
| TC-SETUP-003 | test-database: รหัสผิด → `ok:false`; ข้อมูลถูก → `ok:true` + server_version | Feature |
| TC-SETUP-004 | test-redis: port ไม่มีใครฟัง → `ok:false`; redis จริง → `ok:true` | Feature |
| TC-SETUP-005 | install happy path: เขียน `.env` (merge คอมเมนต์เดิม, APP_KEY/REVERB_APP_KEY สุ่ม, SETUP_COMPLETED=true), marker วาง, admin/workspace/room + owner membership, audit `setup.completed`; หลังจบ gate เปิด + wizard ล็อก (redirect / และ 403 `SETUP_ALREADY_COMPLETED`) | Feature |
| TC-SETUP-006 | install DB probe ไม่ผ่าน → 422 `SETUP_DB_UNREACHABLE` และไม่เขียน `.env`/marker | Feature |
| TC-SETUP-007 | install ขาด field / slug ไม่ผ่าน regex → 422 `VALIDATION_FAILED` (envelope §7) | Feature |
| TC-SETUP-008 | boot โดยไม่มี APP_KEY (container เปล่าจริง): `SetupState::applyPreInstallDefaults` ให้ key ชั่วคราว + cache/session ไฟล์ — `/setup` ต้อง 200 ไม่ใช่ 500 จาก `EncryptCookies`/limiter; key ที่มีอยู่แล้วไม่ถูกแทนที่ | Feature |

#### PCHAT (public support chat — §5.18)
ชนิด **Security** = เทสต์ความปลอดภัย ห้าม skip และห้ามรวบเป็น integration test เดียว

| TC | ทดสอบ | ชนิด |
|---|---|---|
| TC-PCHAT-001 | HMAC happy path: POST `/partner/public-chat/rooms` ที่ลงลายมือชื่อถูก → 201, `room.id` เป็น ULID, `url` = `<APP_URL>/support/<64 hex>`, แถวใน `public_chat_rooms` status `new`, `expires_at` = now + `publicchat.link_ttl_days` | Feature |
| TC-PCHAT-002 | แก้ body 1 ไบต์หลังลงลายมือชื่อ → 401 `API_SIGNATURE_INVALID` และไม่มีแถวถูกสร้าง | Security |
| TC-PCHAT-003 | timestamp เก่า 301 วินาที → 401 `API_TIMESTAMP_SKEW` พร้อม `details.skew_seconds` + `server_time`; 299 วินาที → ผ่าน | Feature |
| TC-PCHAT-004 | nonce เดิมซ้ำภายใน 300 วิ → 409 `API_NONCE_REPLAYED`; nonce ใหม่ key เดิม → ผ่าน | Security |
| TC-PCHAT-005 | key ที่ถูก revoke → 401 `API_KEY_INVALID`; ห้องที่ key นั้นสร้างไว้ยังเปิดอยู่และ visitor GET ได้ 200 | Feature |
| TC-PCHAT-006 | ส่ง `external_ref` เดิมซ้ำ → 200, `id`/`code` เดิม, มีแถวเดียวใน DB (ไม่ใช่ 409/422) | Feature |
| TC-PCHAT-007 | ลงลายมือชื่อบน JSON ที่ serialize ใหม่ (สลับลำดับคีย์) แล้วส่ง bytes เดิม → 401 — ยืนยันกติกา "เซ็น raw bytes" | Security |
| TC-PCHAT-008 | ลายมือชื่อถูกแต่ `publicchat.enabled=false` → 503 `PCHAT_DISABLED` + `Retry-After: 60` (ไม่ใช่ 401) และ API-201 ยังตอบ 200 | Feature |
| TC-PCHAT-009 | visitor POST ข้อความสอง ครั้งด้วย `client_message_id` เดียว → 1 แถว, ครั้งแรก 201 ครั้งที่สอง 200 พร้อม message เดิม | Feature |
| TC-PCHAT-010 | agent สองคนตอบพร้อมกัน → claim ครั้งเดียว, system row `claimed` แถวเดียว, `seq` ต่อเนื่องไม่มีช่องว่างและไม่ซ้ำ | Feature |
| TC-PCHAT-011 | auto-claim ตั้ง `assigned_to`, status `in_progress`, `claimed_at`, `first_response_at` และปล่อย EVT-081 ทั้งสอง room channel + `private-workspace` | Feature |
| TC-PCHAT-012 | API-224: เปลี่ยน assignee และครบทั้งสี่ status บันทึกจริง + เขียน system row + ปล่อย EVT-081; assignee ที่ไม่ใช่ active member ของ ws เดียวกัน → 422; ออกจาก `new` ทั้งที่ยังไม่มี assignee → 422 `PCHAT_INVALID_TRANSITION` | Feature |
| TC-PCHAT-013 | ข้อความของ agent แสดงภายนอกเป็น `Provider (username)` และภายในเป็นผู้ใช้จริง | Feature |
| TC-PCHAT-014 | payload ฝั่ง public ไม่มี user ULID, mentions, read receipt, `assigned_to` หรือ `room.meta` และ `reply_to` มีเฉพาะ `{seq, snippet, deleted}` ไม่มี sender id | Security |
| TC-PCHAT-015 | เปลี่ยน username / provider ภายหลัง → ข้อความเก่ายังแสดงตาม snapshot ตอนเขียน | Feature |
| TC-PCHAT-016 | API-215 ขอ auth ช่อง `private-public-chat.{room ของตน}` → 200 พร้อม auth ที่ถูกเซ็น | Feature |
| TC-PCHAT-017 | API-215 ขอ auth ช่องของห้องอื่น → 403 และไม่มีการเซ็นใด ๆ ถูกคืน | Security |
| TC-PCHAT-018 | API-215 ขอ auth `private-public-chat-staff.{room ของตน}` → 403 | Security |
| TC-PCHAT-019 | channel callback: active member ผ่านทั้งสองช่อง; member ที่ suspended และ member ของ ws อื่น → false | Security |
| TC-PCHAT-020 | visitor ขอ ticket `image`/`video`/`file` → 201 (`uploader_id` NULL, `public_chat_room_id` ตั้งค่า); `avatar` → 422 ก่อนเรียก `UploadService`; นามสกุลต้องห้าม/เกินขนาด → error เดิมไม่เปลี่ยน | Feature |
| TC-PCHAT-021 | attachment ที่มี `public_chat_room_id` ถูก claim โดยข้อความภายในไม่ได้ | Security |
| TC-PCHAT-022 | attachment ภายในถูก claim โดยข้อความ public chat ไม่ได้ | Security |
| TC-PCHAT-023 | ไฟล์ของ visitor เสร็จ → EVT-084 ออกที่สอง room channel ไม่ใช่ `private-user.` | Feature |
| TC-PCHAT-024 | POST `/rooms/{public_chat_room_id}/calls` → 404 และไม่มี endpoint call/meeting ใดคืนผลกับ id นี้ | Security |
| TC-PCHAT-025 | ห้อง public chat ไม่โผล่ใน GET `/rooms`, `/search/messages`, `/search/files` และไม่นับใน workspace unread | Feature |
| TC-PCHAT-026 | ปิดฟีเจอร์: agent/visitor write → 503; visitor GET → 200 `feature_enabled:false, can_send:false, closed_reason:'disabled'`; Filament transcript → 200; เปิดกลับมาแล้ว status/assignee/read pointer/ข้อความครบเท่าเดิม | Feature |
| TC-PCHAT-027 | เปิดลิงก์เดียวกันสอง browser: ส่งได้ทั้งคู่และเห็นข้อความของกันและกัน | Feature |
| TC-PCHAT-028 | หลัง `done`: visitor GET 200 อ่านได้เต็ม, POST 409 `PCHAT_ROOM_CLOSED`; agent PATCH กลับ `in_progress` → visitor POST 201 | Feature |
| TC-PCHAT-029 | หลัง `expires_at`: ทุก route Tier 2 รวม `broadcasting/auth` → 410 `PCHAT_LINK_EXPIRED` | Feature |
| TC-PCHAT-030 | `<img src=x onerror=alert(1)>` เป็น `customer_name` แสดงเป็น text ทั้งหน้า visitor, หน้า agent และ transcript ใน Filament; `=cmd` ถูก prefix guard ใน CSV export | Security |
| TC-PCHAT-031 | cross-workspace: partner key ของ A อ่านห้องของ B ไม่ได้; ทุก endpoint Tier 3 คืน 404 กับ room id ของ ws อื่น; ไม่มี response Tier 2 ใดคืนแถวของ ws อื่น | Security |
| TC-PCHAT-032 | ห้องที่ถูกตั้งเป็น `problem` อ่านได้เป็น `status_public:'open'` ทั้งใน API-210 และ EVT-081 ฝั่ง visitor และไม่มีคีย์ `status` ดิบใน payload ใด; **zero-delta (`in_progress`→`problem`) ต้องไม่ให้ visitor เห็นอะไรเลย** — API-211 ไม่มีแถว `status_changed` (ไม่ใช่แถว `open`→`open`) และไม่มี frame ใดออกช่อง `private-public-chat.{rid}` ทั้ง EVT-080 ของแถวนั้นและ EVT-081; ส่วน transition ที่ขยับจริง (`in_progress`→`done`) ยังได้แถวเดียวที่บรรจุเฉพาะค่า projected (`open`→`closed`) + EVT-081 ฉบับ visitor หนึ่งใบ; ฝั่ง staff (API-221 และ `private-public-chat-staff.{rid}`) เห็น `from`/`to` จริงทุกครั้งทั้งสองกรณี (DEC-074) | Security |
| TC-PCHAT-033 | API-220 `q` เจอห้องจากคำที่ปรากฏเฉพาะใน body ของข้อความ (ไม่ใช่ชื่อลูกค้า/provider/external_ref) | Feature |
| TC-PCHAT-034 | ข้อความ visitor ในห้องที่มี assignee → push 1 ใบถึงคนนั้น title = `customer_name`; ห้องที่ยังไม่มี assignee → 0 push; `Jobs/NotifyMessage` ไม่เคยถูก dispatch | Feature |
| TC-PCHAT-035 | agent ตอบแบบ reply ข้อความ visitor → payload public มี `{seq, snippet, deleted}`; เมื่อข้อความต้นทางถูกลบ ยังแสดงสถานะลบแทน snippet | Feature |
| TC-PCHAT-036 | API-203 rotate-link: คืน `code` ใหม่, code เดิม 404 ทุก route Tier 2 ทันที, ข้อความ/สถานะ/assignee ไม่เปลี่ยน | Feature |
| TC-PCHAT-037 | เรียก partner API สองครั้งห่างกัน 5 วินาที → `last_used_at` ถูกเขียนครั้งเดียว (อย่างมาก 1 ครั้ง/นาที/key) | Feature |
| TC-PCHAT-038 | `secret_ciphertext` ที่ decrypt ไม่ได้ (เช่นหลังหมุน APP_KEY) → 401 `API_KEY_INVALID` + log ระดับ critical ไม่ใช่ 500 | Security |
| TC-PCHAT-039 | เปลี่ยน status เป็นอย่างแรกในห้องที่ยังไม่มีข้อความ → system row ถูกสร้างสำเร็จด้วย `client_message_id` เป็น ULID ที่ server สร้าง | Feature |
| TC-PCHAT-040 | route partner รับเฉพาะ ULID: ใส่ code 64 hex ในตำแหน่ง `{id}` → 404 และไม่มี request path ของ partner ที่มี code อยู่เลย | Security |
| TC-PCHAT-041 | visitor และ agent ส่ง `client_message_id` ค่าเดียวกัน → เกิดสองแถว (unique แยกตาม `sender_kind`) และ replay ของแต่ละฝั่งคืนแถวของตัวเอง; visitor ส่งค่าที่ไม่ใช่ UUID → 422 | Security |
| TC-PCHAT-042 | API-228: `last_read_seq` เดินหน้าอย่างเดียว (seq ต่ำกว่าเดิม = no-op), `unread_count` ใน API-220/221 ถูกต้องต่อ agent, pointer ของ agent อีกคนไม่เปลี่ยน | Feature |
| TC-PCHAT-043 | INSERT `attachments` ที่ `uploader_id` และ `public_chat_room_id` เป็น NULL ทั้งคู่ ถูกปฏิเสธโดย constraint ที่ระดับ DB | Security |
| TC-PCHAT-044 | bearer ของ active member บน Tier 2: GET 200 พร้อม `viewer.kind='member'`; POST message / uploads / complete / typing → 403 `PCHAT_SIGNED_IN`; API-215 ยัง 200 | Security |
| TC-PCHAT-045 | bearer ที่หมดอายุ/ไม่ถูกต้องบน Tier 2 → 401 ไม่ตกไปเป็น visitor เงียบ ๆ | Security |
| TC-PCHAT-046 | API-220 ลำดับ default: `problem` ก่อน → ห้องที่ needs_reply → `last_message_at` desc nulls last, id desc (ตรวจด้วยชุดข้อมูลที่จงใจให้ห้องคุยเยอะแต่ปิดแล้วอยู่ล่าง) | Feature |
| TC-PCHAT-047 | `first_response_at` ถูกประทับโดย UPDATE เดียวกับ auto-claim และไม่ถูกเขียนทับเมื่อ agent ตอบซ้ำ | Feature |
| TC-PCHAT-048 | ออก API key: response มี `Cache-Control: no-store`, แถว audit ไม่มี secret และไม่มี digest ของ secret, และไม่มี endpoint/ฟิลด์/export ใดคืน `secret_ciphertext` | Security |
| TC-PCHAT-049 | limiter แบบ named: visitor เขียน 21 ครั้ง/นาทีบน code หนึ่ง → 429 ขณะที่อีก code ไม่ถูกกระทบ; limiter ของ partner คีย์ด้วย `X-PChat-Key` ไม่ใช่ IP | Feature |
| TC-PCHAT-051 | `PurgeOrphanAttachments`: ไฟล์ของ visitor ที่ถูก claim โดยข้อความแล้วและมีอายุเกิน 24 ชม. **ไม่ถูกลบ**; ticket ของ public chat ที่ไม่มีข้อความอ้างถึงเกิน 24 ชม. ยังถูกลบตามปกติ | Feature |
| TC-PCHAT-060 | Member creates a group room → hashed password, link contains code, `password_hash` never serialised | Feature (`GroupRoomTest`) |
| TC-PCHAT-061 | Wrong password → 403; joining a support room → the same 403 | Feature |
| TC-PCHAT-062 | Guest reads/writes only with token; no token → 401 `PCHAT_GUEST_REQUIRED` | Feature |
| TC-PCHAT-063 | Same name re-enters as the same guest; old token dead, new works; one guest row | Feature |
| TC-PCHAT-064 | Password change revokes every guest; old password refused, new accepted | Feature |
| TC-PCHAT-065 | Two guests may use one `client_message_id` | Feature |
| TC-PCHAT-066 | Room meeting: no guest token → 401; room without meeting → 404 (guest and member) | Feature |
| TC-PCHAT-067 | api-client sends guest header / join / meeting / create payloads (`packages/api-client/src/public-chat.test.ts`) | Unit |
| TC-PCHAT-050 | ลำดับตรวจสอบ: ไม่มี header → 401 ก่อนแตะ DB; key ไม่รู้จัก → 401 ก่อนถึง feature gate; feature gate ถูกเรียกหลังตรวจลายมือชื่อผ่านเท่านั้น (prober แยก "ฟีเจอร์เปิดอยู่ไหม" ไม่ได้) | Security |

#### REXT (room export — §5.19)
| TC | ทดสอบ | ชนิด |
|---|---|---|
| TC-REXT-001 | issue → 201, plaintext `rex_`+64hex ครั้งเดียว, sha256 ที่ at-rest, audit `token_issued` (ไม่มี plaintext/hash ใน context) | Feature |
| TC-REXT-002 | สิทธิ์ออก: room owner/admin + ws admin (ไม่อยู่ในห้องก็ได้) → 201; member ธรรมดา → 403 `ROOM_FORBIDDEN`; คนของ ws อื่นตายที่ workspace.context | Feature |
| TC-REXT-003 | list masked ทั้งหมด, ล่าสุดขึ้นก่อน, revoked รวมอยู่, ไม่มี plaintext ของ token ใดใน response | Feature |
| TC-REXT-004 | list right: member ธรรมดา → 403 | Feature |
| TC-REXT-005 | validation: name required/≤80, `expires_at` ต้องเป็นอนาคต; ห้อง soft-deleted → 404 | Feature |
| TC-REXT-006 | `expires_at` round-trip ผ่าน issuance response | Feature |
| TC-REXT-007 | revoke → 204 + audit + token ถูกรานต่อจากนั้น → 401 `REXT_TOKEN_INVALID` | Feature |
| TC-REXT-008 | revoke idempotent — DELETE ซ้ำ 204, audit แถวเดียว | Feature |
| TC-REXT-009 | revoke ด้วย room+id — ULID ของห้อง A ในพาธห้อง B → 404, list ของ B ไม่มี token ของ A | Feature |
| TC-REXT-010 | ห้อง soft-deleted → 404 ทั้งสาม route; แถว token รอด soft delete | Feature |
| TC-REXT-011 | DM: ทั้งสองฝ่ายเป็น Member → member ถูกรัน 403, ws owner 201 + machine tier อ่าน DM ได้ | Feature |
| TC-REXT-012 | plaintext ไม่ถึง `audit_logs` ทั้ง lifecycle (issued+read+revoked = 3 แถว, ไม่มีค่า/digest) | Security |
| TC-REXT-020 | happy path: envelope + room meta + ข้อความเรียงขึ้นพร้อม sender identity; ไม่มี `reactions`/`my_reaction`; audit `messages_read` ครบ context | Feature |
| TC-REXT-021 | `after_seq` catch-up: message ใหม่กว่าเท่านั้น เรียงขึ้น; ที่ tip = ว่าง + flags ตรง | Feature |
| TC-REXT-022 | `before_seq` กลับหน้าประวัติ | Feature |
| TC-REXT-023 | limit: default = หน้าล่าสุด, explicit = หน้าล่าสุดเรียงขึ้น, 0/101 → 422 | Feature |
| TC-REXT-024 | ข้อความที่ลบแล้วคง tombstone (seq + sender, `body:null`, `deleted_at`) — FR-MSG-003 parity | Feature |
| TC-REXT-025 | `reply_to` snippet มาพร้อม parent (id/seq/sender_id/snippet/deleted) | Feature |
| TC-REXT-026 | system row มาพร้อม `system_event` payload, `sender:null` | Feature |
| TC-REXT-030 | ไม่มี bearer → 401 `REXT_TOKEN_INVALID` | Security |
| TC-REXT-031 | bearer ผิดรูป (สั้น/prefixผิด/case/uppercase) + header ชื่อผิด → 401 ทั้งหมด | Security |
| TC-REXT-032 | token รูปแบบถูกแต่ไม่รู้จัก → 401 (ไม่มี enumeration oracle) | Security |
| TC-REXT-033 | revoked → 401 **code เดียวกับ** unknown | Security |
| TC-REXT-034 | หมดอายุ → 401 `REXT_TOKEN_EXPIRED` + `details.expires_at` | Security |
| TC-REXT-035 | binding: token ของห้อง A บนพาธห้อง B → 403 `REXT_ROOM_MISMATCH`; ห้องตัวเองยังใช้ได้ | Security |
| TC-REXT-036 | ห้องของ ws อื่น → 404 ทั้งสองทิศทาง (ไม่มี cross-workspace oracle) | Security |
| TC-REXT-037 | ห้อง soft-deleted → 404 แม้ token ยัง live | Feature |
| TC-REXT-038 | ห้องลับหมดอายุ → 410 `ROOM_EXPIRED` (เช็คก่อน binding) | Feature |
| TC-REXT-039 | `last_used_at` ถูกระstamp ครั้งเดียว + throttle 1 write/นาที; audit ยังเขียนทุก request | Feature |
| TC-REXT-040 | ห้องว่าง → 200, 0 ข้อความ, audit count 0, seq null ทั้งสอง | Feature |
| TC-REXT-041 | workspace archived ยังอ่านได้ (read-only tier) | Feature |
| TC-REXT-042 | `user_agent` ลงใน audit context | Feature |
| TC-REXT-050 | Filament issue: plaintext ใน notification ครั้งเดียว + คำเตือน server-side-only; ไม่ leak ใน model/state/table/page/audit; token ใช้จริงได้ | Feature |
| TC-REXT-051 | หน้า token carries `Cache-Control: no-store` + Livewire back-button-cache middleware ลงทะเบียนจริง | Feature |
| TC-REXT-052 | Filament revoke: แถวรูด, audit, read → 401, action หาย, แถวไม่ถูก delete | Feature |
| TC-REXT-053 | Filament rotate: old revoked + plaintext ใหม่ครั้งเดียว + expiry อนาคต carry over | Feature |
| TC-REXT-054 | rotate ไม่ปลุก deadline ที่เลยไปแล้ว (expiry ใหม่ = NULL) | Feature |
| TC-REXT-055 | resource ไม่มี edit/delete; page = index เท่านั้น | Unit |

#### TR (AI message translation — FR-TR, DEC-110)
| TC | ทดสอบ | ชั้น |
|---|---|---|
| TC-TR-001 | เมนูข้อความมี Translate กดแล้วบับเบิลเดิมขยายในที่ | E2E |
| TC-TR-002 | ข้อความต้นฉบับอยู่ครบด้านบน, คำแปลอยู่ใต้เส้นคั่น | E2E |
| TC-TR-003 | ไทย/อังกฤษ pin สองอันดับแรกของ picker + เครื่องหมายถูกที่ภาษาปัจจุบัน | E2E |
| TC-TR-004 | search กรองได้ + สลับภาษาแปลใหม่ทันที (+ scope matrix ซ่อนเมนูข้อความที่แปลไม่ได้) | E2E + Feature |
| TC-TR-005 | แปลล้วน: prompt มีแค่ system+body, ไม่มี history/memories, temperature 0.1 | Feature (Http::fake capture) |
| TC-TR-006 | คำสั่งที่ฝังในข้อความถูกแปล ไม่ถูกทำตาม (translation-only system prompt) | Feature |
| TC-TR-007 | อนุรักษ์ emoji/URL/mention/line break ตรงไป provider | Feature |
| TC-TR-008 | เปิดซ้ำ/สลับกลับภาษาที่ cache แล้ว = ไม่ยิง API | E2E |
| TC-TR-009 | reload แล้วคำแปล (expanded) กลับมาโดยไม่ยิง API | E2E |
| TC-TR-010 | สลับห้องแล้วกลับมา = cache ยังอยู่ | E2E |
| TC-TR-011 | ปิดเบราว์เซอร์สมบูรณ์แล้วเปิดใหม่ (persistent profile) = cache กลับมา, ไม่ยิง API | E2E |
| TC-TR-012 | logout ล้างทุก key ของบัญชี | E2E |
| TC-TR-013 | บัญชีอื่นไม่เห็น cache (key namespaced ต่อ userId + ล้างตอน logout) | Unit (chat-core) + TC-TR-012 |
| TC-TR-014 | แก้ไขข้อความ → source_version ไม่ตรง → cache ถูกทิ้ง → เปิดใหม่ยิง API ใหม่ | E2E |
| TC-TR-015 | ลบข้อความ → cache ของข้อความนั้นถูกเด้ง | E2E |
| TC-TR-016 | copy ได้คำแปลอย่างเดียว (clipboard ตรง string) | E2E |
| TC-TR-017 | provider ล้ม → inline error + กด retry สำเร็จได้ | E2E |
| TC-TR-018 | สลับภาษาเร็ว ๆ จบที่ตัวเลือกสุดท้าย (seq guard) | E2E |
| TC-TR-019 | สมาชิกคนอื่นไม่เห็นว่าเราแปล (ไม่มี event/broadcast) | Feature |
| TC-TR-020 | desktop popover + mobile bottom sheet | E2E |
| TC-TR-021 | light + dark scheme ของ picker/section | E2E |
| TC-TR-022 | ขยายบับเบิลกลางลิสต์ไม่ดัน scroll (±2px) | E2E |
| TC-TR-023 | logout กลาง request → response มาทีหลังไม่เขียน cache | E2E |
| TC-TR-024 | API ปฏิเสธ non-member (403) และซ่อนข้อความห้องอื่น (404) | Feature |
| TC-TR-025 | ไม่มี message row ถูกสร้าง + ไม่มี event dispatch + token usage ลง ai_usage_daily | Feature |

#### WEB-DND (drag & drop attachments — FR-WEB-DND, DEC-111)
| TC | ทดสอบ | ชั้น |
|---|---|---|
| TC-WEB-DND-001..006 | overlay: Files drag opens with room name + count badge; hides on leave; depth counter (no flicker); text drags never open; multi-file drop stages in selection order + uploads; drop never auto-sends | E2E |
| TC-WEB-DND-007..011 | engine: drop outside the surface neither navigates nor attaches; folder-only drop rejected with one summary; mixed folder+files drop; room change mid-drag attaches nothing; Escape resets | E2E |
| TC-WEB-DND-012..014 | overlay pointer-events:none (sees through); mobile inset; dark scheme surface | E2E |
| TC-WEB-DND-015..019 | dragover preventDefault (browser never opens the file); dragend/blur/visibilitychange resets; sidebar untouched; overlay `pointer-events:none` no dragleave loops; Files-only gate vs URL drags | E2E + Manual (browser-combo cases recorded NOT TESTED where OS drag is required) |
| TC-WEB-DND-020..022 | tray unify (drop + picker + paste → one `addFiles`); card reaches ready and clears progress; friendly error + successful retry | E2E |
| TC-WEB-DND-023..026 | permanent rejection hides retry; cancel mid-upload removes the card and never resumes; 3-concurrent queue in selection order (queued → starts when a slot frees); send order = selection order | E2E |
| TC-WEB-DND-027..030 | byte-identical duplicate warns but stages; overflow scrolls inside the tray, never the page; remove-all empties tray + cancels queued; aria-labels + aria-live + keyboard removal | E2E |
| TC-WEB-DND-031..040 | card matrix: image cover thumb + click preview (MediaViewer); video poster + duration + play overlay, preview failure never fails upload; document tint per family; long/Thai filename truncation at 320px; remove button ×; blob URL revoke on remove/unmount | E2E subset + Manual (real codecs recorded NOT TESTED) |
| TC-WEB-DND-041..052 | lifecycle: queued → creating → uploading (real bytes) → processing (indeterminate) → ready / error; progress patch throttle; retry re-enqueues retained File; duplicate key = name+size+lastModified+type; mixed valid/invalid one summary; no auto-send after last upload completes | E2E + chat-core vitest |
| TC-WEB-DND-051 | send guard: text + in-flight upload never sends; hint shown; button/Enter/send all gated | E2E (regression-first) |
| TC-WEB-DND-053..058 | isolation: room switch mid-upload resets; logout cancels + revokes; send-then-drop race belongs to the next message; no new blocking dialogs; no cross-room leak; stale callback cannot send | E2E + code review |
| TC-WEB-DND-059..066 | a11y & i18n: all strings via `chat.dnd.*`/`chat.attach.*` (th+en); aria-live polite, no per-percent announcements; full keyboard path; 200% zoom usable; no signed URLs in UI; Thai/English copies complete | E2E subset + Manual |
| TC-WEB-DND-067..070 | visual: light overlay, dark overlay, mobile, tablet — screenshots in `docs/test-reports/2026-12-20-drag-drop-upload/` | Screenshots |

#### WEB-MEET (permanent meeting links — FR-MEET-001, DEC-112)
| TC | ทดสอบ | ชั้น |
|---|---|---|
| TC-MEET-WEB-001 | create form: default 7 days (168); เลือก "∞ Never expires" ส่ง `expires_in_hours: null` และการ์ดใหม่แสดง "Never expires" | E2E |
| TC-MEET-WEB-002 | card states: permanent (link + Open meeting); expired ("Expired", มีแค่ revive select, ไม่มี link/actions); ended ("Ended", ไม่มี select) | E2E |
| TC-MEET-WEB-003 | expiry select ต่อการ์ดแปลงเป็นถาวร: PUT `{expires_in_hours: null}`, การ์ดตาม, select รีเซ็ต placeholder | E2E |
| TC-MEET-WEB-004 | expiry select สั้นลง: PUT `{expires_in_hours: 24}` | E2E |
| TC-MEET-WEB-005 | PUT ล้มเหลว (409): error alert, select รีเซ็ตกลับ placeholder, ไม่แสดง success ปลอม | E2E |
| TC-MEET-WEB-006 | meeting card ในแชท: lobby `expires_at: null` แสดง `chat.meetingCardNever` (ไม่หมดอายุ) แทนวันที่ | E2E |

#### PERM (table-driven policy tests)
| TC | ทดสอบ |
|---|---|
| TC-PERM-001..020 | `WorkspacePolicy` ทุกเซลล์ตาราง 6.1 × role (member/admin/owner/SA) |
| TC-PERM-021..050 | `RoomPolicy` ทุกเซลล์ตาราง 6.2 × role × settings (`everyone`/`admins`) |
| TC-PERM-051..056 | `RoomPolicy` DM ตาราง 6.3 |
| TC-PERM-057..060 | `MessagePolicy` edit/delete: sender/other/room-admin/ws-admin × window expired |
| TC-PERM-061..070 | `AiConversationPolicy` / `AiMemoryPolicy` ตาราง 6.4 × (owner/other/ws-admin/SA) × `admin_review_enabled` |

> Implementation: Pest `dataset()` จากตาราง markdown นี้ (parse ตอน test) เพื่อให้ spec ↔ test ตรงกันเสมอ (TASK-QA-005)

### 12.5 Test Case Catalog — chat-core (TypeScript, ใช้ร่วม web/mobile)
| TC | ทดสอบ |
|---|---|
| TC-CORE-001 | `MessageStore.apply(message.created)` แทรกเรียง seq |
| TC-CORE-002 | seq ซ้ำ (WS + REST) → dedupe by id |
| TC-CORE-003 | `client_message_id` ตรงกับ optimistic → replace ไม่ duplicate |
| TC-CORE-004 | gap detection: มี 10 ได้ 12 → emit `needsFill(after=10)` และ hold 12 จน fill เสร็จ |
| TC-CORE-005 | fill คืน 11 → render 11,12 ตามลำดับ |
| TC-CORE-006 | fill timeout 10s → render 12 พร้อม marker "อาจมีข้อความหาย" แล้ว retry background |
| TC-CORE-007 | `message.updated` แทน body/edited_at |
| TC-CORE-008 | `message.deleted` → placeholder, ไม่เปลี่ยน seq |
| TC-CORE-009 | `UnreadCalculator` ตรงกับ backend (shared fixtures JSON) |
| TC-CORE-010 | workspace badge ไม่นับ muted |
| TC-CORE-011 | app badge รวมทุก ws |
| TC-CORE-012 | mark-read throttle 1s, ส่ง max seq ที่เห็น |
| TC-CORE-013 | `SyncEngine.onReconnect()` เรียก `/sync?since` แล้วห้องเปิดอยู่เรียก `after_seq` |
| TC-CORE-014 | rooms_removed → ลบจาก store + unsubscribe |
| TC-CORE-015 | reconnect < 2s → ไม่ sync |
| TC-CORE-016 | backoff 1,2,4,…,30 วิ + jitter |
| TC-CORE-017 | typing: whisper ทุก 3s ขณะพิมพ์ต่อเนื่อง, หยุด → ไม่ส่ง |
| TC-CORE-018 | typing TTL 5s หมด → เอาชื่อออก |
| TC-CORE-019 | ≤3 ชื่อ + "และอีก N" |
| TC-CORE-020 | `CacheAdapter` interface: save/load rooms+messages ต่อ (user, ws) |
| TC-CORE-021 | logout → `clearAll()` |
| TC-CORE-022 | เก็บ 200 ข้อความล่าสุด/ห้อง (LRU) |
| TC-CORE-023 | โหลดจาก cache แล้ว sync ไม่ทำให้ scroll กระโดด (store แจ้ง `prependCount`) |
| TC-CORE-024 | cache schema version mismatch → wipe |
| TC-CORE-025 | Outbox enqueue → optimistic message status=pending, ไม่มี seq, เรียงท้าย |
| TC-CORE-026 | online → flush FIFO ต่อห้อง, ใช้ client_message_id เดิม |
| TC-CORE-027 | 201 → แทน optimistic ด้วยของจริง |
| TC-CORE-028 | 4xx (เช่น 403) → failed ทันที ไม่ retry |
| TC-CORE-029 | 5xx/network → retry 3 (backoff) → failed |
| TC-CORE-030 | retry manual จาก failed |
| TC-CORE-031 | ลบ pending ออกจาก outbox |
| TC-CORE-032 | outbox persist ผ่าน CacheAdapter (restart แล้วยังอยู่) |
| TC-CORE-033 | `TokenManager`: access หมดอายุ → refresh 1 ครั้งแม้มี 5 request พร้อมกัน (single-flight) |
| TC-CORE-034 | refresh fail 401 → emit `loggedOut` |
| TC-CORE-035 | `AttachmentUrlRefresher`: URL หมดอายุ → refetch `/attachments/{id}` |
| TC-CORE-036 | `MarkdownLite.render` escape HTML, รองรับ **bold** _italic_ `code` และ autolink; ไม่ render `<img>`/raw HTML |
| TC-CORE-037 | `SystemMessageFormatter` ทุก kind ทั้ง th/en |
| TC-CORE-038 | `RelativeTime` ตาม timezone/locale |
| TC-CORE-040 | `AiStreamStore`: apply delta ตาม index ต่อกัน | 
| TC-CORE-041 | index กระโดด → hold, fetch `/ai/messages/{id}`, resume จาก last_index | 
| TC-CORE-042 | completed event แทน content ทั้งก้อน (authoritative) | 
| TC-CORE-043 | reconnect ระหว่าง streaming → refetch แล้วต่อ; status completed → แสดงเต็ม | 
| TC-CORE-044 | cancel → optimistic status cancelled, ไม่รับ delta หลังจากนั้น | 
| TC-CORE-045 | failed event → แสดง error + retry action | 
| TC-CORE-046 | 202 response → optimistic user msg + assistant placeholder (typing dots) | 
| TC-CORE-047 | `MarkdownFull.render` sanitize: ตัด script/iframe/raw html, คง table/code/link (noopener) | 
| TC-CORE-048 | delta throttle render ≤ 30 fps (batch state updates) | 
| TC-CORE-049 | conversation list update จาก `ai.conversation.updated` (title) | 
| TC-CORE-050 | AI cache adapter: list + 100 msgs/conversation, ล้างเมื่อ logout | 
| TC-CORE-061 | `needsReply` = true เมื่อ `last_visitor_seq > last_agent_seq` และ status ≠ `done` | 
| TC-CORE-062 | `filterPublicChatRooms` กรอง status + assignee (`me`/`none`/ULID) + q + needsReply พร้อมกัน | 
| TC-CORE-063 | `agentExternalName(provider, username)` = `provider (username)` — นิยามเดียวใช้ร่วม server fixture และทั้งสอง client | 
| TC-CORE-064 | `isPublicChatCode` รับเฉพาะ `^[a-f0-9]{64}$` (ปฏิเสธตัวพิมพ์ใหญ่ ความยาวผิด ช่องว่างท้าย) | 
| TC-CORE-065 | `visitorDisplayName` trim, cap 120, ตัด C0/C1 และ U+200B–U+200F / U+202A–U+202E, ว่างหลัง trim → invalid | 
| TC-CORE-066 | `publicChatStatusLabel`/`Tone` ครบทั้งสี่สถานะ × locale `th`/`en` | 
| TC-CORE-067 | `publicChatStatusPublic`: new/in_progress/problem → `open`, done → `closed` | 
| TC-CORE-AVATAR-001 | FR-PROF-006 — `checkAvatarFile` accepts jpeg/png/webp/gif ≤5 MB, only GIF animated | Unit |
| TC-CORE-AVATAR-002 | FR-PROF-006 — refuses other types before size, oversize and empty files | Unit |
| TC-CORE-AVATAR-003 | FR-PROF-006 — extension fallback only when the declared type is missing | Unit |
| TC-CORE-AVATAR-004 | FR-PROF-006 — `avatarSource`: animated only without reduced motion, md only when large | Unit |
| TC-CORE-AVATAR-005 | FR-PROF-006 — zoom-1 centred crop = centre square of the short edge | Unit |
| TC-CORE-AVATAR-006 | FR-PROF-006 — pan clamped so the image always covers the circle | Unit |
| TC-CORE-AVATAR-007 | FR-PROF-006 — zoom bounded 1–4× and keeps the centre point | Unit |
| TC-CORE-AVATAR-008 | FR-PROF-006 — output never upscales, never exceeds 1024 px | Unit |
| TC-CORE-AVATAR-009 | FR-PROF-006 / EVT-087 — `MessageStore.updateSenders` re-stamps every loaded row, emits only on change | Unit |
| TC-CORE-AVATAR-010 | FR-PROF-007 — `parseParticipantAvatar` reads `{avatar}` from LiveKit metadata; missing `animated` → null | Unit |
| TC-CORE-AVATAR-011 | FR-PROF-007 — guest/missing/malformed metadata → null, never throws | Unit |
| TC-CORE-AVATAR-012 | FR-PROF-007 — only absolute http(s) URLs accepted; bad `animated` drops only the animation | Unit |
| TC-CORE-068 | queue comparator เรียง problem → needsReply → `last_message_at` desc nulls last, id desc; `publicChatLinkPath(code)` = `/support/${code}` | 
| TC-CORE-069 | `classifyLink` ticket: with/without `ws`, lower/upper ULID, wrong origin, extra/duplicate/invalid params, look-alike hosts, userinfo tricks, non-http schemes, over-long URL | Vitest |
| TC-CORE-070 | `classifyLink` meeting: 64 lowercase hex only (no upper-case, length, slash, query) | Vitest |
| TC-CORE-071 | `/support`, `/join` and every other app path → `internal-plain`; same hostname other scheme/port → `internal-plain` | Vitest |
| TC-CORE-072 | `extractLinkCards` first-link-wins, `max`, `[text](url)` by href, fenced / inline code skipped, trailing punctuation, CRLF, huge input | Vitest |
| TC-CORE-073 | `ticketReturnPath` / `meetingReturnPath` whitelist (reject `//evil`, `/board/x`, `javascript:`, extra params, newline) | Vitest |
| TC-CORE-074 | `ticketLinkUrl` round trip through `classifyLink` / `ticketReturnPath` | Vitest |
| TC-CORE-075 | `linkPreviewLabel` + `roomPreviewText` swap only the ticket/meeting URL for its label, keep note and "คุณ:" prefix | Vitest |
| TC-CORE-076 | `resolveWebDeviceId` — two accounts on one browser get two different, individually stable ids; the legacy per-profile key is never adopted | Vitest |
| TC-CORE-077 | `resolveWebDeviceId` / `mintWebDeviceId` — invalid stored id replaced; storage that throws (or is null) still yields a valid id; mint replaces only that user's id | Vitest |
| TC-CORE-078 | `withDeviceIdRecovery` — id accepted: one call, no re-mint | Vitest |
| TC-CORE-079 | `withDeviceIdRecovery` — `DEVICE_FORBIDDEN` → re-mint and retry exactly once; a second refusal surfaces (no loop) | Vitest |
| TC-CORE-080 | `withDeviceIdRecovery` / `isDeviceForbidden` — any other failure is rethrown without re-minting | Vitest |
| TC-CORE-PROFPOP-001 | FR-PROF-009 — `findExistingDmRoomId`: DM match, groups / null peer / undefined list ignored | Vitest |
| TC-CORE-PROFPOP-002 | FR-PROF-009 — `findExistingDmRoomId` skips secret DMs | Vitest |
| TC-CORE-PROFPOP-003 | FR-PROF-009 — `classifyDmError`: 404, 422 ROOM_DM_SELF, other 422, 403, NetworkError/TypeError, 429, 5xx | Vitest |
| TC-CORE-PROFPOP-004 | FR-PROF-009 — `isAiBotUsername` matches only the reserved username | Vitest |
| TC-CORE-PROFPOP-005 | FR-PROF-009 — `profile.*` i18n keys identical in th and en | Vitest |
| TC-API-CLIENT-CARD-001 | api-client `ticketCard` / `linkPreview`: verb, path, encoded `url`, `X-Workspace-Id` | Vitest |

### 12.6 Test Case Catalog — Web
| TC | ทดสอบ | ชนิด |
|---|---|---|
| TC-WEB-001 | Login form: validation, error code → i18n message, must_change → redirect | RTL+MSW |
| TC-WEB-002 | Workspace switcher แสดง badge และสลับแล้ว room list เปลี่ยน | RTL |
| TC-WEB-003 | Room list เรียง/filter/search local | RTL |
| TC-WEB-004 | Message list virtualized โหลดเพิ่มเมื่อ scroll ขึ้น | RTL |
| TC-WEB-005 | Composer: Enter ส่ง, Shift+Enter ขึ้นบรรทัด, ปุ่ม disabled เมื่อว่าง | RTL |
| TC-WEB-006 | Paste/drag ไฟล์ → preview + progress + ลบก่อนส่ง | RTL |
| TC-WEB-007 | ไฟล์เกิน limit → error inline ก่อน upload | RTL |
| TC-WEB-008 | Context menu: edit/delete เฉพาะที่มีสิทธิ์ (ตาม my_role, sender, window) | RTL |
| TC-WEB-009 | Edit inline → Esc ยกเลิก, Enter บันทึก, แสดง "(แก้ไขแล้ว)" | RTL |
| TC-WEB-010 | Delete confirm → placeholder | RTL |
| TC-WEB-011 | Lightbox รูป, video player, file download link มี filename | RTL |
| TC-WEB-012 | Reply: quote block, click → scroll to | RTL |
| TC-WEB-013 | Room info: members, role badges, actions ตาม permission | RTL |
| TC-WEB-014 | Create group dialog: validate name, member picker | RTL |
| TC-WEB-015 | Delete room ต้องพิมพ์ชื่อเมื่อ >10 คน | RTL |
| TC-WEB-016 | XSS: body `<img onerror>` render เป็น text | RTL |
| TC-WEB-017 | Unread divider "ข้อความใหม่" อยู่ถูกตำแหน่ง | RTL |
| TC-WEB-018 | Read receipt DM "อ่านแล้ว" | RTL |
| TC-WEB-019 | Typing indicator | RTL |
| TC-WEB-020 | Reconnect banner แสดงเมื่อหลุด >5s | RTL |
| TC-WEB-021 | หลัง reconnect ข้อความที่พลาดโผล่ | RTL+mock Echo |
| TC-WEB-022 | token refresh โปร่งใส (ไม่เด้ง login) | RTL+MSW |
| TC-WEB-030 | ขอ permission push หลังกดปุ่มเท่านั้น | RTL |
| TC-WEB-031 | Service worker รับ push → แสดงเมื่อ tab ไม่ focus ห้องนั้น | Unit (sw) |
| TC-WEB-032 | คลิก notification → เปิดห้อง | Unit (sw) |
| TC-WEB-033 | Mute menu ตัวเลือก 4 แบบ | RTL |
| TC-WEB-040 | สลับ th/en ทุกหน้าไม่มี key หาย (i18n lint) | Unit |
| TC-WEB-041 | วันที่ตาม timezone ผู้ใช้ | Unit |
| TC-WEB-042 | system messages แปลถูก | Unit |
| TC-WEB-050 | Keyboard: Tab ทั่วถึง, Esc ปิด dialog, aria-label | axe + RTL |
| TC-WEB-060 | หน้า AI: list conversation, แชทใหม่, rename inline, archive, delete confirm | RTL |
| TC-WEB-061 | Streaming: ตัวอักษรต่อกัน + cursor; ปุ่ม Stop ระหว่างสร้าง; Copy code block | RTL |
| TC-WEB-062 | Markdown เต็ม render table/code/heading; XSS payload ใน AI answer ไม่ execute | RTL |
| TC-WEB-063 | failed → error + ปุ่มลองใหม่; quota → แสดง resets_at | RTL |
| TC-WEB-064 | Consent dialog ครั้งแรก บล็อกการส่งจนกด "เข้าใจแล้ว" | RTL |
| TC-WEB-065 | หน้าความจำ: list/delete/clear/toggle | RTL |
| TC-WEB-066 | banner "ผู้ดูแลสามารถตรวจสอบ" แสดงเมื่อ admin_review_enabled | RTL |
| TC-WEB-067 | AI entry ซ่อนเมื่อ status.allowed_in_workspace=false | RTL |
| TC-WEB-068 | Enter ส่ง / Shift+Enter ขึ้นบรรทัด / disabled ขณะ generating | RTL |
| TC-WEB-069 | เปิด 2 tab: tab B เห็น stream ของ tab A | RTL+mock Echo |
| TC-WEB-070 | "ส่งไปห้อง…" dialog เลือกห้อง (P1) | RTL |
| TC-WEB-072 | Public Chat rail entry active เฉพาะ `/public-chat*` และ Conversations ไม่ติดพร้อมกัน; badge = summary.new + summary.problem | RTL |
| TC-WEB-073 | List page: ทุก filter ถูกส่งเป็น query string ไป server และอยู่ใน query key (ไม่มีการกรอง list ที่ fetch มาแล้วใน memory) | RTL+MSW |
| TC-WEB-074 | หน้าสนทนาฝั่ง agent ไม่มีปุ่ม call/meeting อยู่ใน tree เลย | RTL |
| TC-WEB-075 | หน้า `/support/:code` mount นอก CallProvider/EchoProvider, แสดงข้อความตาม `room.locale` (`th` default), socket ล้ม → polling `?after_seq=` ทุก 5 วินาที | RTL+MSW |
| TC-WEB-076 | หน้า visitor: ข้อความ agent แสดง `Provider (username)` เป็น text node; `customer_name` ที่มี HTML ไม่ถูก execute; ไม่มี raw `status` ปรากฏใน UI | RTL |
| TC-WEB-077 | หน้า visitor เมื่อ `viewer.kind='member'`: composer ถูกแทนด้วยข้อความ "คุณลงชื่อเข้าใช้เป็น X — เปิดใน Public Chat" และส่งข้อความไม่ได้ (FR-PCHAT-013) | RTL |
| TC-WEB-071 | Mobile (pointer:coarse): ตัวควบคุมกรอกข้อมูลทุกตัวที่มองเห็น (composer/login/ฯลฯ) computed font ≥16px, focus ไม่ zoom หน้า, viewport ไม่ปิด pinch zoom (DEC-058) | Playwright (mobile emulation) |

**E2E (Playwright) — `TC-E2E-WEB-*`**: login → change password → create DM → send text → other browser sees it → edit → delete → create group → add member → upload image → mute → switch workspace → logout (10 flows) + AI: consent → new conversation → ส่งข้อความ → เห็น streaming จาก mock provider → stop → rename → memory page → delete conversation (3 flows)

### 12.7 Test Case Catalog — Mobile
| TC | ทดสอบ | ชนิด |
|---|---|---|
| TC-MOB-001 | เปิดแอปมี cache → แสดงห้องทันที แล้ว sync | Jest |
| TC-MOB-002 | SQLite adapter ผ่าน contract test เดียวกับ web IndexedDB adapter | Jest |
| TC-MOB-003 | cache แยก user/ws | Jest |
| TC-MOB-004 | logout wipe SQLite + SecureStore | Jest |
| TC-MOB-005 | schema migration ของ SQLite | Jest |
| TC-MOB-006 | 200 msg/room LRU | Jest |
| TC-MOB-007 | cold start ≤1.5s (perf test on device — manual) | Manual |
| TC-MOB-008 | เปลี่ยน ws ไม่ล้าง cache ws เดิม | Jest |
| TC-MOB-009 | ส่งขณะ offline → pending icon | RNTL |
| TC-MOB-010 | กลับออนไลน์ → ส่งตามลำดับ | RNTL |
| TC-MOB-011 | ปิดแอปแล้วเปิด → outbox อยู่ | Jest |
| TC-MOB-012 | failed → retry/ลบ | RNTL |
| TC-MOB-013 | attachment offline: เก็บ local path, upload เมื่อออนไลน์ | Jest |
| TC-MOB-014 | ไฟล์ local หาย → failed พร้อมข้อความ | Jest |
| TC-MOB-020 | Image picker/camera → บีบอัด ≤1920px | Jest (mock) |
| TC-MOB-021 | Video >50MB → compress 1080p | Jest (mock) |
| TC-MOB-022 | Document picker blocked ext → error | RNTL |
| TC-MOB-023 | Upload progress + cancel | RNTL |
| TC-MOB-030 | Token register on login, remove on logout | Jest |
| TC-MOB-031 | Foreground push ห้องอื่น → banner; ห้องเดียวกัน → ไม่แสดง | Jest |
| TC-MOB-032 | Tap → deep link ถูกห้อง/ws (สลับ ws ถ้าจำเป็น) | Detox/Maestro |
| TC-MOB-033 | Badge sync เมื่อ foreground | Jest |
| TC-MOB-034 | Android channel ids | Jest |
| TC-MOB-035 | Permission denied → แสดงวิธีเปิด | RNTL |
| TC-MOB-036 | Notification grouped by room (iOS thread-id) | Manual |
| TC-MOB-040 | SecureStore เก็บ refresh token, ไม่ log | Jest |
| TC-MOB-041 | Keyboard avoid composer | Manual/Maestro |
| TC-MOB-042 | `426 APP_UPDATE_REQUIRED` → หน้าบังคับอัปเดต | RNTL |
| TC-MOB-050 | หน้า AI: list + chat + streaming ผ่าน Echo | RNTL |
| TC-MOB-051 | offline → composer disabled + ข้อความ | RNTL |
| TC-MOB-052 | background ระหว่าง stream → กลับมา refetch แล้วต่อ | Jest |
| TC-MOB-053 | push `ai_completed` tap → deep link ai/{id} | Maestro |
| TC-MOB-054 | consent dialog | RNTL |
| TC-MOB-055 | memory page | RNTL |
| TC-MOB-056 | cache AI conversations SQLite | Jest |

**E2E (Maestro) — `TC-E2E-MOB-*`**: login, send text, receive push (tap → open room), send photo from gallery, offline send → online flush, switch workspace, logout (7 flows, nightly)

### 12.8 CI Pipeline (GitHub Actions)
```
on: pull_request, push main
jobs:
  lint            → php-cs-fixer/pint, phpstan level 8, eslint, tsc --noEmit, spectral openapi
  test-api        → services: postgres:16, redis:7, minio ; pest --coverage --min=75 ; domain ≥85 (script) ; AI ใช้ Http::fake เท่านั้น (Http::preventStrayRequests)
                   ; reverb ต้องรันด้วย (artisan reverb:start :8088) — phpunit ใช้ BROADCAST_CONNECTION=reverb + queue sync → broadcast ยิง HTTP จริงระหว่าง test
  test-core       → vitest --coverage (≥90)
  test-web        → vitest ; build
  test-mobile     → jest
  contract        → php artisan openapi:diff (routes vs spec) ; pnpm gen:client && git diff --exit-code
  audit           → composer audit ; pnpm audit --audit-level=high
  e2e-web         → docker compose -f ci.yml up ; playwright (on main + nightly)
  e2e-mobile      → maestro cloud/emulator (nightly)
  build-images    → on main: docker build api, web ; push registry ; deploy via Coolify webhook (TASK-INF-006)
```

### 12.9 Traceability (FR → API/EVT → TC)
| FR | API | EVT | TC |
|---|---|---|---|
| FR-AUTH-001..007 | 001–007 | 025 | AUTH-001..032 |
| FR-WS-001..005 | 010–015, 050 | 020,021,024 | WS-001..021 |
| FR-ROOM-001..012 | 020–031 | 001–006 | ROOM-001..055, ROOM-070..082, CORE-060, PERM-021..056 |
| FR-PROF-001 | 008–009 | 022 | PROF-001..005 |
| FR-PROF-006 | 009, 060 | 086, 087 | PROF-006..018, CORE-AVATAR-001..009, WEB-AVATAR-001..010 |
| FR-MSG-001..009 | 040–044 | 010–012,015 | MSG-001..054, CORE-001..008 |
| FR-MSG-011 | 047 | 010 | MSG-061..071, WEB-078..080 |
| FR-MSG-012 | 237..239 | 089 | MSG-072..083, CORE-REACT-001..005, WEB-REACT-001..010 |
| FR-MSG-013 | 240..241 | 064 | MSG-084..098, MEET-CARD-001, CORE-069..075, API-CLIENT-CARD-001, WEB-LINK-001..012 |
| FR-KAN-007 | 240 | 064 | KAN-016..020, WEB-TSHARE-001..008, CORE-073..074 |
| FR-MEDIA-001..006 | 060–062 | 030 | MEDIA-001..035 |
| FR-READ-001..003 | 045–046 | 013,024 | READ-001..014, CORE-009..012 |
| FR-RT-001..004 | 090, 074 | 014,040 | RT-001..010, CORE-013..019 |
| FR-NOTI-001..006 | 070–074 | — | NOTI-001..024, WEB-030..033, MOB-030..036 |
| FR-SRCH-001..003 | 080–081 | — | SRCH-001..012 |
| FR-ADM-001..013 | (Filament) | 020,021,023 | ADM-001..056 |
| FR-OFF-001..003 | — | — | CORE-020..032, MOB-001..014 |
| FR-I18N-001 | — | — | WEB-040..042, CORE-037..038 |
| FR-WEB-001 | — | — | WEB-071 |
| FR-PCHAT-001..034 | 200–203, 210–216, 220–228 | 080–085 | PCHAT-001..051, CORE-061..068, WEB-072..077 |
| FR-REXT-001..006 | 247–250 | — | REXT-001..055 |
| FR-AI-001..020 | 100–119 | 050–057 | AI-001..121, CORE-040..050, WEB-060..070, MOB-050..056, ADM-057..066, PERM-061..070 |
| Section 6 | — | — | PERM-001..070 |

---

## 13. Work Breakdown ตาม Platform

Size: S ≤ 1 วัน · M 2–3 วัน · L 4–5 วัน · XL > 1 สัปดาห์ (แตกย่อยก่อนเริ่ม) — ประมาณการสำหรับ dev 1 คน + AI agent

### 13.1 Backend (BE)
| Task | งาน | Size | Phase | Depends | Refs |
|---|---|---|---|---|---|
| TASK-BE-001 | Bootstrap Laravel 12, Postgres, Redis, MinIO, Reverb, Horizon, Pest, phpstan, pint; Docker dev compose | M | PH1 | — | §3 |
| TASK-BE-002 | Migrations + models + factories ทั้งหมดใน §4 (รวมตาราง P2) | L | PH1 | 001 | §4 |
| TASK-BE-003 | Auth: login/refresh/logout/sessions/change-password, PasswordPolicy, lockout, middleware chain | L | PH1 | 002 | FR-AUTH-* |
| TASK-BE-004 | Workspace context middleware + global scopes + policies (Workspace/Room/Message/Attachment) + PERM tests | M | PH1 | 003 | FR-WS-003, §6 |
| TASK-BE-005 | Workspace endpoints: me/workspaces, members, workspace, sync | M | PH1 | 004 | FR-WS-001/005, MSG-009 |
| TASK-BE-006 | Rooms: create dm/group, list, get, update, members add/remove/role, leave, delete | L | PH1 | 004 | FR-ROOM-001..008, 011 |
| TASK-BE-007 | Messages text: create (seq lock, idempotency), list (cursor), system messages, last_user_seq | L | PH1 | 006 | FR-MSG-001/003/007/009 |
| TASK-BE-008 | Realtime: channel auth, events EVT-001..013,015,020..025, room.activity, unread_changed debounce | M | PH1 | 007 | FR-RT-001, §9 |
| TASK-BE-009 | Read receipts + unread calc + focus endpoint | M | PH1 | 007 | FR-READ-* |
| TASK-BE-010 | Audit log service + listeners | S | PH1 | 002 | NFR-SEC-009 |
| TASK-BE-011 | App settings (cached) + `/health` | S | PH1 | 002 | FR-ADM-009/013 |
| TASK-BE-012 | OpenAPI spec v1 + validator middleware in tests + client generation | M | PH1 | 005–009 | §7, §8 |
| TASK-BE-013 | Uploads: presigned, complete, sniff, limits, quota, purge job | L | PH2 | 007 | FR-MEDIA-001 |
| TASK-BE-014 | Media workers: ImageProcessor, VideoProcessor, DeleteAttachment, orphan purge | L | PH2 | 013 | FR-MEDIA-002/003/005 |
| TASK-BE-015 | Messages with attachments + type resolver + signed URLs + `/attachments/{id}` | M | PH2 | 013 | FR-MSG-002, MEDIA-004 |
| TASK-BE-016 | Edit / delete message + edit history + moderator path | M | PH2 | 007 | FR-MSG-005/006 |
| TASK-BE-017 | Reply/quote + mentions parser + `/me/mentions` | M | PH2 | 007 | FR-MSG-004/008 |
| TASK-BE-018 | Devices + PushDecisionService + FCM sender + notification settings + DND | L | PH2 | 009 | FR-NOTI-001/002/005 |
| TASK-BE-019 | Hide/pin rooms, room notification settings | S | PH2 | 006 | FR-ROOM-009/010 |
| TASK-BE-020 | Presence (Redis heartbeat, flush) + typing whisper allow | S | PH2 | 008 | FR-RT-003/004 |
| TASK-BE-021 | Retention jobs, PurgeDeletedRooms, restore room | M | PH2 | 006, 014 | §4.3, FR-ADM-011 |
| TASK-BE-022 | Search messages (FTS + trgm) + files | M | PH4 | 007, 015 | FR-SRCH-* |
| TASK-BE-023 | ClamAV integration | S | PH3 | 014 | FR-MEDIA-006 |
| TASK-BE-024 | Multipart upload (>50MB) | M | PH3 | 013 | FR-MEDIA-001 |
| TASK-BE-025 | `X-App-Version` gate + `426` | S | PH3 | 003 | §7 |
| TASK-BE-026 | Reverb horizontal scaling (Redis pubsub), load test scripts k6 | M | PH4 | 008 | NFR-PERF |
| TASK-BE-027 | In-app notification center | M | PH4 | 018 | FR-NOTI-006 |
| TASK-BE-030 | AI schema (§4 ai_*), factories, `ai_providers` model + encrypted key cast, settings keys, policies | M | PH2 | 002 | §4, FR-AI-011 |
| TASK-BE-031 | `AiProvider` interface + `OpenAiCompatibleProvider` (SSE parser, retries, timeouts, SSRF guard, listModels/testConnection) + fixtures | L | PH2 | 030 | FR-AI-012/019 |
| TASK-BE-032 | Conversations/messages endpoints, status, consent, quota/rate limit/concurrency, focus | M | PH2 | 030 | FR-AI-001..003, 010, 013 |
| TASK-BE-033 | `GenerateAiReply` job: Redis buffer, DeltaBatcher, events, cancel, usage, push | L | PH2 | 031, 032 | FR-AI-003/004 |
| TASK-BE-034 | `TokenEstimator` + `ContextBuilder` + `CompactConversation` + overflow retry | L | PH2 | 033 | FR-AI-005 |
| TASK-BE-035 | User memory: `ExtractMemories`, parser, dedupe/cap, inject, memories endpoints, `ai.memories.changed` | L | PH2 | 034 | FR-AI-006/007 |
| TASK-BE-036 | `GenerateTitle`, purge/prune jobs, usage rollup, circuit breaker + alerts | M | PH2 | 033 | FR-AI-008, §4.3, NFR-OPS-011 |
| TASK-BE-037 | Regenerate / edit-resend, share to room, AI search | M | PH4 | 033 | FR-AI-009/015/020 |
| TASK-BE-038 | PDPA export รวม AI, deactivate flow รวม AI | S | PH2 | 035 | FR-AI-013 |

### 13.2 Admin Panel (ADM — Filament, อยู่ใน apps/api)
| Task | งาน | Size | Phase | Depends |
|---|---|---|---|---|
| TASK-ADM-001 | Filament install, admin guard, IP allowlist, session timeout | S | PH1 | BE-003 |
| TASK-ADM-002 | User resource: create (temp password), edit, suspend/unsuspend/deactivate, reset password, unlock | M | PH1 | BE-003 |
| TASK-ADM-003 | Workspace resource + membership relation manager (assign/role/remove) + retention fields | M | PH1 | BE-005 |
| TASK-ADM-004 | Audit log resource (read-only, filters, CSV export) | S | PH1 | BE-010 |
| TASK-ADM-005 | Settings page (§4.4) with validation | S | PH1 | BE-011 |
| TASK-ADM-006 | Dashboard: health, Horizon link, failed jobs | S | PH1 | BE-011 |
| TASK-ADM-007 | Room moderation: list/search, members, view messages (audited), delete msg/room, restore, export | M | PH2 | BE-016, BE-021 |
| TASK-ADM-008 | Storage dashboard + quota alert | S | PH2 | BE-014 |
| TASK-ADM-009 | Sessions/devices per user | S | PH2 | BE-018 |
| TASK-ADM-010 | CSV bulk import users | S | PH2 | ADM-002 |
| TASK-ADM-011 | 2FA TOTP for admins | S | PH3 | ADM-001 |
| TASK-ADM-012 | AI Provider resource (ฟอร์มตาม FR-AI-011), key masking, default toggle, allowed workspaces, Test connection + Load models actions | M | PH2 | BE-031 |
| TASK-ADM-013 | AI settings keys ใน Settings page (§4.4 `ai.*`) + feature flags | S | PH2 | ADM-005 |
| TASK-ADM-014 | AI usage dashboard (per ws/user/day, cost estimate, error rate, latency) + conversation metadata list (content gated by review flag + audit) | M | PH2 | BE-036 |

### 13.3 Shared packages (CORE)
| Task | งาน | Size | Phase | Depends |
|---|---|---|---|---|
| TASK-CORE-001 | Monorepo (pnpm + turborepo), tsconfig, eslint, vitest, shared i18n JSON, zod schemas, constants from §4.4 | S | PH1 | — |
| TASK-CORE-002 | api-client: generated types + fetch wrapper (auth header, ws header, error envelope, request-id, 426 handler) + TokenManager single-flight refresh | M | PH1 | BE-012 |
| TASK-CORE-003 | chat-core: MessageStore, gap-fill, dedupe, UnreadCalculator, EventRouter | L | PH1 | 002 |
| TASK-CORE-004 | chat-core: SyncEngine (reconnect/backoff/sync), mark-read throttle | M | PH1 | 003 |
| TASK-CORE-005 | chat-core: MarkdownLite, SystemMessageFormatter, RelativeTime | S | PH1 | 001 |
| TASK-CORE-006 | chat-core: typing, presence stores | S | PH2 | 003 |
| TASK-CORE-007 | chat-core: CacheAdapter interface + contract tests; Outbox | L | PH3 | 003 |
| TASK-CORE-008 | chat-core: AttachmentUrlRefresher, upload orchestrator (presign→put→complete, progress, cancel) | M | PH2 | 002 |
| TASK-CORE-009 | chat-core: `AiStreamStore` (delta ordering, gap refetch, completed authoritative, cancel/failed), conversation list store, MarkdownFull sanitizer | M | PH2 | 003 |
| TASK-CORE-010 | chat-core: AI cache adapter (list + 100 msgs) + contract tests | S | PH3 | 007, 009 |

### 13.4 Web (WEB)
| Task | งาน | Size | Phase | Depends |
|---|---|---|---|---|
| TASK-WEB-001 | Vite + React + router + TanStack Query + Zustand + i18next + Tailwind + design tokens; auth guard, layout | M | PH1 | CORE-002 |
| TASK-WEB-002 | Login, must-change-password, no-workspace state | S | PH1 | 001 |
| TASK-WEB-003 | Workspace switcher + badges | S | PH1 | 001 |
| TASK-WEB-004 | Sidebar room list (virtualized, filter, local search, unread) + new DM/group dialogs + member picker | M | PH1 | CORE-003 |
| TASK-WEB-005 | Chat view: virtualized message list, day dividers, unread divider, infinite scroll both directions, jump-to-latest | L | PH1 | CORE-003 |
| TASK-WEB-006 | Composer: text, Enter/Shift+Enter, emoji picker, draft per room (local), @mention autocomplete (PH2) | M | PH1 | 005 |
| TASK-WEB-007 | Echo integration + reconnect banner + event routing | M | PH1 | CORE-004 |
| TASK-WEB-008 | Room info panel: members, roles, add/remove, leave, rename, avatar, delete (confirm), settings | M | PH1 | 004 |
| TASK-WEB-009 | Profile settings page (display name, avatar, locale, timezone, sessions list) | S | PH1 | 001 |
| TASK-WEB-010 | Attachments: drag/paste/picker, preview grid, progress, cancel, error; render image (lightbox), video, file card | L | PH2 | CORE-008 |
| TASK-WEB-011 | Edit/delete/reply UI, "(แก้ไขแล้ว)", placeholder, quote scroll | M | PH2 | 005 |
| TASK-WEB-012 | Read receipts, typing indicator, presence dots | S | PH2 | CORE-006 |
| TASK-WEB-013 | Web push: service worker, FCM, permission UX, click-to-open, focus reporting | M | PH2 | BE-018 |
| TASK-WEB-014 | Notification settings (room mute menu, DND page) | S | PH2 | BE-018 |
| TASK-WEB-015 | Hide/pin rooms, hidden filter | S | PH2 | BE-019 |
| TASK-WEB-016 | IndexedDB cache (Dexie) via CacheAdapter | M | PH3 | CORE-007 |
| TASK-WEB-017 | Search UI (messages/files), room media tab, jump to result | M | PH4 | BE-022 |
| TASK-WEB-018 | Accessibility pass + keyboard shortcuts (Ctrl+K quick switch) | S | PH4 | — |
| TASK-WEB-019 | Playwright E2E suite + CI | M | PH1→ | all |
| TASK-WEB-020 | AI page: sidebar entry, conversation list (new/rename/archive/delete), routing `/ai/:id` | M | PH2 | CORE-009 |
| TASK-WEB-021 | AI chat view: streaming render (markdown เต็ม, code copy, cursor), composer, stop, retry, quota/error states, consent dialog, admin-review banner | L | PH2 | 020 |
| TASK-WEB-022 | Memory page (list/delete/clear/toggle/manual add) | S | PH2 | 020 |
| TASK-WEB-023 | Web push `ai_completed` + focus reporting for AI conversation | S | PH2 | 013 |
| TASK-WEB-024 | Regenerate/edit-resend UI, share-to-room dialog, AI search | M | PH4 | BE-037 |

### 13.5 Mobile (MOB — React Native / Expo)
| Task | งาน | Size | Phase | Depends |
|---|---|---|---|---|
| TASK-MOB-001 | Expo app (dev client), expo-router, theming, i18n, SecureStore token, api-client wiring | M | PH3 | CORE-002 |
| TASK-MOB-002 | Login / change password / workspace switcher | S | PH3 | 001 |
| TASK-MOB-003 | Room list + chat screen (FlashList inverted), composer, keyboard handling | L | PH3 | CORE-003/004 |
| TASK-MOB-004 | Echo (pusher-js RN) + reconnect + app state (background → reconnect) | M | PH3 | CORE-004 |
| TASK-MOB-005 | SQLite CacheAdapter + Outbox + offline UX | L | PH3 | CORE-007 |
| TASK-MOB-006 | Media: camera, gallery, document picker, compression (image/video), upload progress, background upload | L | PH3 | CORE-008 |
| TASK-MOB-007 | Media render: image viewer (pinch), video player, file open/share | M | PH3 | 006 |
| TASK-MOB-008 | Push: expo-notifications, FCM/APNs setup, channels, deep links, badge, foreground banner | L | PH3 | BE-018 |
| TASK-MOB-009 | Room info, members, edit/delete/reply, read receipts, typing, presence | M | PH3 | 003 |
| TASK-MOB-010 | Notification settings, mute, hide/pin | S | PH3 | 009 |
| TASK-MOB-011 | Force update screen (426), Sentry, OTA updates (EAS Update) | S | PH3 | 001 |
| TASK-MOB-012 | Distribution: EAS build, iOS TestFlight/ABM, Android internal track/APK, signing docs | M | PH3 | — |
| TASK-MOB-013 | Maestro E2E + CI nightly | M | PH3 | all |
| TASK-MOB-014 | Search UI | M | PH4 | BE-022 |
| TASK-MOB-015 | AI screens: list + chat (streaming via Echo, markdown render, stop/retry), consent, offline state | L | PH3 | CORE-009 |
| TASK-MOB-016 | AI push `ai_completed` deep link + focus reporting + SQLite cache | M | PH3 | 008, CORE-010 |
| TASK-MOB-017 | Memory page + AI settings | S | PH3 | 015 |

### 13.6 Infra / DevOps (INF)
| Task | งาน | Size | Phase |
|---|---|---|---|
| TASK-INF-001 | docker-compose dev (api, reverb, worker, scheduler, postgres, redis, minio, mailpit) + `make up/test` | S | PH1 |
| TASK-INF-002 | Prod compose / Coolify services: api (php-fpm+nginx), reverb, horizon workers ×N (queues: default, media, push, retention), scheduler | M | PH1 |
| TASK-INF-003 | nginx: `/api`, `/ws` (upgrade, timeouts 75s), `/admin`, `/storage` proxy → MinIO, `client_max_body_size 250m`, gzip, security headers, rate limit zone | M | PH1 |
| TASK-INF-004 | Cloudflare: DNS, WebSocket on, cache bypass `/api`, `files.` subdomain | S | PH1 |
| TASK-INF-005 | MinIO: buckets, policies, SSE, lifecycle (tmp), backup mirror | S | PH2 |
| TASK-INF-006 | CI/CD (§12.8) + deploy webhook + rollback script (reuse deploy-prod pattern) | M | PH1 |
| TASK-INF-007 | Backups: pg_dump cron, retention, restore runbook + quarterly drill | S | PH1 |
| TASK-INF-008 | Observability: Sentry projects, JSON logs, uptime monitor, Horizon alerts, queue lag alert | S | PH1 |
| TASK-INF-009 | Secrets management in Coolify, `.env.example`, rotation runbook | S | PH1 |
| TASK-INF-010 | ClamAV container | S | PH3 |
| TASK-INF-011 | FCM project, APNs key, web push VAPID, store credentials | S | PH2 |
| TASK-INF-012 | Load test env + k6 in CI (nightly) | M | PH4 |
| TASK-INF-013 | Reverb multi-instance + Redis scaling config | M | PH4 |
| TASK-INF-014 | Queue `ai` worker service (Horizon supervisor แยก, timeout 660s), egress allowlist ไป host ของ provider (firewall/nginx), `mock-ai` container สำหรับ dev/CI/load, alert rules (NFR-OPS-011) | M | PH2 |

### 13.7 QA / Process (QA)
| Task | งาน | Size | Phase |
|---|---|---|---|
| TASK-QA-001 | Test conventions doc, factories, helpers (§12.3) | S | PH1 |
| TASK-QA-002 | Coverage gates in CI | S | PH1 |
| TASK-QA-003 | Shared fixtures JSON (unread calc, markdown cases) used by Pest + Vitest | S | PH1 |
| TASK-QA-004 | `openapi:diff` command (routes ↔ spec) | S | PH1 |
| TASK-QA-005 | Permission matrix parser → Pest datasets | S | PH1 |
| TASK-QA-006 | Manual test checklist per release (mobile-specific) | S | PH3 |
| TASK-QA-007 | Security review checklist + ZAP baseline | S | PH2 |
| TASK-QA-008 | AI test fixtures (SSE streams, provider error cases), TokenEstimator fixtures (ไทย/อังกฤษ/โค้ด พร้อมค่าจริงจาก provider), prompt snapshot tests, `Http::preventStrayRequests` ใน CI | S | PH2 |

---

## 14. Phases, Milestones & Definition of Done

### 14.1 Phases
| Phase | Scope | Exit criteria |
|---|---|---|
| **PH1 — MVP (Web + text)** | BE-001..012, ADM-001..006, CORE-001..005, WEB-001..009,019, INF-001..004,006..009, QA-001..005 | 10 pilot users ใช้ 2 สัปดาห์; E2E web ผ่าน; coverage gates ผ่าน; runbook deploy/rollback/restore มี |
| **PH2 — Media + Edit/Delete + Push (web) + AI Assistant (web)** | BE-013..021, BE-030..036,038, ADM-007..010, ADM-012..014, CORE-006,008,009, WEB-010..015, WEB-020..023, INF-005,011,014, QA-007,008 | อัปโหลด 200MB สำเร็จ; push web ทำงานบน Chrome/Firefox/Edge; edit/delete sync ทุก client; **AI**: คุยยาว 300+ turns ไม่ overflow, streaming overhead p95 ≤ 300ms, memory ถูกสกัดและ inject ข้าม conversation ได้, admin ตั้งค่า provider + test connection ผ่าน, quota ทำงาน |
| **PH3 — Mobile** | MOB-001..013, MOB-015..017, CORE-007,010, WEB-016, BE-023..025, ADM-011, INF-010, QA-006 | TestFlight + internal Android; offline outbox ผ่าน; push tap → ห้องถูกต้อง; crash-free ≥ 99% ใน 2 สัปดาห์ |
| **PH4 — Search & scale & AI extras** | BE-022,026,027,037, WEB-017,018,024, MOB-014, INF-012,013 | ค้นไทยได้; load test ผ่าน NFR-PERF; Reverb 2 instances; AI regenerate/share/search |

### 14.2 Definition of Done (ทุก task)
- [ ] Code ตรง FR/AC ที่อ้าง; ไม่มี behavior นอก spec โดยไม่มี DEC
- [ ] Unit + feature tests ตาม TC ที่ map, ชื่อ test มี TC ID, ผ่านใน CI
- [ ] Coverage ไม่ต่ำกว่า gate
- [ ] `openapi.yaml` อัปเดตถ้าแตะ API และ client gen ไม่ diff
- [ ] Audit log / events / error codes ตาม spec
- [ ] i18n key ครบ th/en
- [ ] Section 16 Changelog มี entry; ถ้ามี DEC/OQ ใหม่เพิ่มใน §15/§17
- [ ] Reviewed โดยคน ≥ 1 (AI-authored PR ต้องมี human review เสมอ)
- [ ] ไม่มี TODO ที่ไม่มี task ID

### 14.3 Success Metrics (post-launch)
| Metric | Leading/Lagging | Target | วัดจาก |
|---|---|---|---|
| DAU / จำนวนบัญชี active | Leading | ≥ 70% ใน 30 วัน | `audit_logs auth.login` |
| ข้อความ/ผู้ใช้/วัน | Leading | ≥ 20 | `messages` |
| Push delivery success | Leading | ≥ 97% | job metrics |
| Crash-free sessions (mobile) | Leading | ≥ 99.5% | Sentry |
| p95 send latency | Leading | ≤ 300 ms | Sentry perf |
| ทีมเลิกใช้เครื่องมือแชทภายนอกสำหรับงานภายใน | Lagging | 90 วัน | survey |
| Support tickets เรื่อง chat | Lagging | ≤ 5/เดือน หลังเดือนที่ 2 | helpdesk |
| AI weekly active users | Leading | ≥ 40% ของ active users | `ai_usage_daily` |
| AI generation success rate | Leading | ≥ 98% (ไม่นับ cancelled) | `ai_messages.status` |
| AI ต้นทุน/ผู้ใช้/เดือน | Lagging | ≤ งบที่ PO กำหนด (OQ-014) | usage dashboard |

---

## 15. Decision Log

| ID | Decision | เหตุผล / ทางเลือกที่ไม่เลือก | วันที่ |
|---|---|---|---|
| DEC-001 | Backend = Laravel 12 + Reverb | ทีมถนัด, Filament ให้ admin ฟรี; ไม่เลือก Node/NestJS เพราะเพิ่ม stack | 2026-09-06 |
| DEC-002 | Mobile = React Native (Expo) ไม่ใช่ Flutter | แชร์ `chat-core`/api-client/i18n กับ web ได้ ลด logic ซ้ำ; Flutter ต้องเขียน sync/outbox 2 ชุด | 2026-09-06 |
| DEC-003 | Postgres + ULID | เรียงตามเวลาได้, ไม่ leak count, index locality ดีกว่า UUIDv4 | 2026-09-06 |
| DEC-004 | MinIO self-host แทน S3/R2 | requirement ข้อมูลอยู่ภายใน; รองรับ S3 API เปลี่ยนไป R2 ได้ทีหลังโดยแก้ env | 2026-09-06 |
| DEC-005 | ไม่ transcode video ใน v1 | ต้นทุน CPU/เวลา; client บีบอัดก่อน; poster + playable flag พอ | 2026-09-06 |
| DEC-006 | Access token opaque (Sanctum-style hashed) + refresh rotation แทน JWT | revoke ได้ทันที, ไม่ต้องจัดการ key rotation; ต้นทุน 1 query (cache 60s) ยอมรับได้ | 2026-09-06 |
| DEC-007 | member ใหม่เห็นประวัติทั้งหมดของห้อง | ใช้เพื่อ onboarding คนเข้าโครงการ; ถ้าต้องการ "เห็นตั้งแต่เข้า" ทำเป็น setting ห้องใน P2 | 2026-09-06 |
| DEC-008 | ลบข้อความไม่ลด unread ของคนอื่น | ลดความซับซ้อน; client จัดการ visual เอง | 2026-09-06 |
| DEC-009 | subscribe ห้องละ channel, cap 200 ห้อง + `room.activity` ผ่าน private-user | ง่ายต่อ policy per room; ทางเลือก "channel เดียวต่อ user" ทำให้ fan-out ที่ server หนักและ typing/read ยุ่ง | 2026-09-06 |
| DEC-010 | ค้นหาไทยด้วย pg_trgm ก่อน, Meilisearch ใน P2 | ไม่เพิ่ม service ตอน MVP; trgm พอสำหรับ < 5M ข้อความ | 2026-09-06 |
| DEC-011 | Web เก็บ refresh token ใน localStorage, access ใน memory | flow เดียวกับ mobile, ไม่ต้องทำ cookie/CSRF แยก; ชดเชยด้วย CSP เข้ม + rotation + reuse detection; ทบทวนถ้ามี XSS finding | 2026-09-06 |
| DEC-012 | DM ลบไม่ได้ ซ่อนได้ | ป้องกันฝ่ายเดียวลบประวัติของอีกฝ่าย; ตรง requirement "ลบได้ถ้าเป็นเจ้าของ" เพราะ DM ไม่มีเจ้าของ | 2026-09-06 |
| DEC-013 | soft delete + purge 30 วัน (ห้อง) / 24 ชม. (ไฟล์ของข้อความ) | กู้คืนผิดพลาดได้, ตรง PDPA ที่ต้องมี retention ชัดเจน | 2026-09-06 |
| DEC-014 | Reactions/pin/forward/link preview = P2 แต่สร้าง schema ตอน PH1 *(Reactions ทำแล้ว — DEC-098)* | กันแก้ migration ภายหลัง | 2026-09-06 |
| DEC-015 | AI conversation เก็บในตาราง `ai_*` แยกจาก rooms/messages และผูกกับ user ไม่ผูก workspace | semantics ต่างกัน (streaming, regenerate, summary, token accounting, ไม่มี member); ผู้ใช้เห็นบทสนทนาชุดเดียวไม่ว่าจะอยู่ ws ไหน; ทางเลือก "room type=ai" ทำให้ unread/push/policy ของ room ปนกัน | 2026-09-06 |
| DEC-016 | User memory เป็นของ user ข้าม workspace | เป็นข้อมูลเกี่ยวกับตัวบุคคล ไม่ใช่ข้อมูลของ ws; ถ้าต้องแยกต่อ ws ทำเป็น setting ใน P2 | 2026-09-06 |
| DEC-017 | ลบ conversation ไม่ลบ memories ที่สกัดจากมัน | ผู้ใช้จัดการ memories แยกในหน้าความจำ; ลิงก์ source เก็บไว้ให้ดูที่มา | 2026-09-06 |
| DEC-018 | Token นับด้วย estimator แบบ conservative + calibrate จาก usage จริง แทน tokenizer เฉพาะโมเดล | provider เปลี่ยนได้ทุกเมื่อ ไม่มี tokenizer ของ GLM ใน PHP; margin 10% + safety 2% พอ; usage จริงจาก provider ใช้บันทึกและปรับ ratio | 2026-09-06 |
| DEC-019 | Streaming ส่งผ่าน queue worker → Reverb (`private-user`) ไม่ใช่ SSE จาก API โดยตรง | ใช้ WS เดิมได้ทั้ง web/mobile, generation ไม่หยุดเมื่อ client หลุด, multi-device เห็นพร้อมกัน, cancel/timeout ควบคุมที่ server; ต้นทุน = ต้องมี worker `ai` แยก | 2026-09-06 |
| DEC-020 | SA เห็นเฉพาะ metadata/usage ของ AI conversation โดย default; เนื้อหาต้องเปิด `ai.admin_review_enabled` + audit + แจ้งผู้ใช้ | ผู้ใช้ "ปรึกษาทุกเรื่อง" กับ AI → ต้องเชื่อว่าเป็นส่วนตัว; องค์กรยังมีทางตรวจสอบเมื่อจำเป็นแบบโปร่งใส | 2026-09-06 |
| DEC-021 | ไม่มี outbox/offline สำหรับ AI; ห้าม private IP เป็น base_url เว้น env | AI ต้องออนไลน์อยู่แล้ว; SSRF guard แต่เปิดทางให้ self-host LLM ภายใน (Ollama/vLLM OpenAI-compatible) ผ่าน `AI_ALLOW_PRIVATE_HOSTS` | 2026-09-06 |
| DEC-022 | **PH1 build**: dev topology แบบ hybrid — PHP/Vite บน host + stateful (pg/redis/minio/mailpit) + Reverb ใน docker; ต้องรัน `make dev-worker` บน host เพราะ broadcast เป็น queued event | วนเร็ว ไม่ต้อง rebuild container ตอนแก้โค้ด; มี `full` compose profile สำหรับ smoke test all-container | 2026-09-07 |
| DEC-023 | **PH1 build**: host port ที่ถูกใช้งาน (6379, 8080) → remap เป็น 6380/8088 (+5433/9100/9101) | Docker Desktop บนเครื่อง dev ถือ port เดิมอยู่; แก้ผ่าน env ได้ทั้งหมด | 2026-09-07 |
| DEC-024 | **PH1 build**: test catalog รันจริง ~116 Pest TC (subset ของ §12) + 23 vitest + E2E smoke; ไม่มี coverage gate รอบนี้ | เลือก TC ที่พิสูจน์ correctness แกน (auth/rooms/seq/idempotency/read/realtime/admin) ก่อน; เก็บส่วนที่เหลือไว้เติมตาม PR | 2026-09-07 |
| DEC-025 | **PH1 build**: `openapi.yaml` เป็นเอกสาร minimal ของ endpoints ที่ส่งมาจริง และ api-client เขียนมือ (ไม่ codegen, ไม่มี `openapi:diff` gate) | ความเร็วใน PH1; ประเภท share ผ่าน `packages/shared` อยู่แล้ว | 2026-09-07 |
| DEC-026 | **PH1 build**: `room.activity` fan-out ให้สมาชิกทุกคนในห้อง (ยังไม่ทำ cap 200 ห้องของ DEC-009) + `workspace.unread_changed` ยิงทันทีไม่ debounce 500ms | จำนวนห้อง/สมาชิกใน PH1 เล็ก; ปรับทีหลังเมื่อมีโหลดจริง | 2026-09-07 |
| DEC-027 | **PH1 build**: `/sync` เป็น minimal (rooms + unread) ไม่มี members_changed | ใช้ invalidation จาก WS event แทนในเบื้องต้น | 2026-09-07 |
| DEC-028 | **PH1 build**: common-password list ใช้ ~100 รายการ bundled (ไม่ใช่ top-10k) | ลดขนาด repo; เสริมภายหลังได้จากไฟล์ env/external | 2026-09-07 |
| DEC-029 | **PH1 build**: admin deactivate ผู้ใช้ ยังไม่แทรก `member_deactivated` system message ในทุกห้อง (เอาเฉพาะ revoke + membership removed) | ลด side-effect ตอน bulk; ทำเป็น queued job ใน P2 | 2026-09-07 |
| DEC-030 | **PH1 build**: พิสูจน์ message concurrency ด้วย schema guard (unique index `(room_id, seq)`, `(room_id, sender_id, client_message_id)`) + burst 20 messages ต่อเนื่อง แทนการ spawn process ขนาน | Pest รัน single-process; unique constraint คือกลไกจริงที่กัน seq ซ้ำ | 2026-09-07 |
| DEC-031 | **PH1 build**: รูป `workspaces` ใน login response ให้เป็นโครงเดียวกับ `/me/workspaces` (WorkspaceSummary แบบซ้อน) ผ่าน `WorkspaceSummaryBuilder` กลาง; `total_unread` ส่ง 0 แล้วให้ client คำนวณจาก room list | ลดโอกาส type เพี้ยนระหว่าง endpoint; unread รวมที่แท้จริงอยู่ที่ room list อยู่แล้ว | 2026-09-07 |
| DEC-032 | **PH1 build**: scope ที่ผู้ใช้อนุมัติให้ตัดออก — mobile ทั้งหมด และ media upload/AI/push/search/hide/pin/typing/presence/edit-delete/mentions (สร้าง schema ไว้ตาม DEC-014) | เร่งให้ได้ vertical slice ใช้งานจริงก่อน | 2026-09-07 |
| DEC-033 | **PH1 build**: E2E ใช้ puppeteer-core + Chrome บนเครื่อง (headless 2 browsers: login 2 users, DM, realtime, read receipt, group + system message, workspace switch) แทน Playwright grid | ไม่ต้องดาวน์โหลด browser; พอสำหรับ gate ใน `make e2e`; ระหว่างรันต้อง flush cache redis (rate limiter login 5/min/IP) | 2026-09-07 |
| DEC-034 | **PH2 media (lite worker)**: ไม่มี ffmpeg บน host → วิดีโอข้าม poster/duration/dimensions (ส่ง `ready` ทันที และเล่นจาก presigned URL ตรง ๆ); EXIF strip บน original เลื่อนออก (thumbnail เป็น webp re-encode จึงไม่มี EXIF อยู่แล้ว); HEIC ไม่แปลงเป็น JPEG (GD อ่านไม่ได้ — ได้แค่เก็บ original) | งาน worker ที่เหลือต้องใช้ ffmpeg/libvips ใน container เต็มรูปแบบ (`full` profile); ส่วนที่ส่งได้ทุกอย่างยังครบตาม FR-MEDIA-001/004 | 2026-09-07 |
| DEC-035 | **PH2 media**: ยอมให้ `attachment_ids` ที่ status `uploaded` ด้วย (นอกเหนือจาก `ready`/`processing` ตาม FR-MSG-002) | ช่วงะหว่าง `complete` กับ `ProcessAttachment` pickup มี race เล็ก ๆ — `uploaded` คือไฟล์ที่ตรวจสองแล้ว (size+sniff ผ่าน) จึงปลอดภัยให้ส่งได้ | 2026-09-07 |
| DEC-036 | **PH2 media (local disk)**: presigned PUT/GET บน disk `local` ไม่มี native support → สร้าง signed URLของ API เอง (`PUT /uploads/{id}/binary`, `GET /attachments/{id}/file/{variant}` ผ่าน middleware `signed`) ผ่าน `MediaUrls::registerLocalCallbacks`; disk `s3` (MinIO/Spaces) ใช้ presigned จริงตาม spec | dev ที่ไม่มี MinIO ก็รัน media flow ได้ครบ; production ยังได้ direct-to-storage ตาม FR-MEDIA-001 | 2026-09-07 |
| DEC-037 | **PH2 media (web composer)**: รอ `attachment.ready` ด้วย polling `GET /attachments/{id}` (ทุก 1.5s สูงสุด ~15s) แทนการฟัง EVT-030 ใน composer | เก็บ uploader state ให้อยู่ใน hook เดียว (self-contained); EVT-030 ยัง broadcast จริงสำหรับ consumer อื่น เช่น mobile/push ในอนาคต | 2026-09-07 |
| DEC-038 | **Cloud infra**: DO Spaces bucket `robert-888` ตั้ง CORS rule (PUT/GET, `AllowedOrigins: *`, headers `*`) ผ่าน PutBucketCors เพื่อให้ browser PUT ตรงไป Spaces ได้ | จำเป็นสำหรับ presigned PUT จาก browser; **ควรล็อก origin เป็น domain จริงก่อน production** และ bucket นี้ share กับ project อื่น — พิจารณาแยก bucket สำหรับ banana-chat | 2026-09-07 |
| DEC-039 | **PH2 AI (list envelope)**: API-101/106 เปลี่ยนเป็นซ้อน array+pagination ใน `data` — `{data:{conversations,next_cursor}}` และ `{data:{messages,has_more_before,oldest_seq,summary_up_to_seq}}` แทน `{data:[…]}` + `meta` คู่ขนาน | api-client unwrap `{data}` แล้ว dropped key พี่น้อง (`meta`); ให้เหมือน pattern ของ MessageController (API-041) ที่ pagination อยู่ใน `data` — cursor ใช้งานได้จริงฝั่ง client | 2026-09-07 |
| DEC-040 | **PH2 AI (usage rollup)**: `RollupAiUsage` (FR-AI-014 monthly rollup) เลื่อนออก — §4.2 ไม่มีตาราง monthly และแบบสอบถาม usage อ่าน `ai_usage_daily` ตรง ๆ | ขนาดข้อมูลรายวันยังเล็ก (ต่อ user 365 แถว/ปี); สร้าง rollup เมื่อมีตาราง monthly + หน้ารายงาน SA จริงใน PH3 | 2026-09-07 |
| DEC-041 | **PH2 AI (web markdown)**: TC-CORE-047 ทำแบบ minimal — code fence ``` → `<pre>` เท่านั้น (React escape ทุกอย่าง → XSS-safe), ไม่ render table/link/bold ของ markdown เต็ม | ลด dependency; `MarkdownFull` renderer (tables/links noopener) เลื่อนไป PH3 เมื่อมีความต้องการจริง | 2026-09-07 |
| DEC-042 | **PH4 AI (superseded wire field)**: §8.9 `ai_message` เพิ่ม field `superseded_at` (nullable, additive) ใน `AiBroadcast::message` | FR-AI-009 "ดูสลับ 1/2" ต้องรู้ว่าแถวไหนถูกแทนที่เมื่อ `?include_superseded=1` (TC-AI-030) — ไม่มี field นี้ client แยกเวอร์ชันไม่ได้; ใส่ทุกที่ที่ใช้ serializer เดียวกัน (API-106/107/114/115/116/117) | 2026-09-07 |
| DEC-043 | **First-run installer (WordPress-style)**: เพิ่ม §5.15 FR-SETUP-001..006 + API-120..123 — ก่อนติดตั้ง (ไม่มี marker และ APP_KEY ว่าง) ทุก request ถูก gate ไป `/setup`; wizard blade เซิร์ฟตรงจาก API ไม่มี build step; probe ผ่านแล้วเขียน `.env` แบบ merge + `migrate --force` + สร้าง system admin/workspace/ห้องแรก + marker `storage/app/setup-complete` แล้วล็อกตัวเอง | ลด friction ตอน deploy ใหม่ให้เท่า WordPress ("กรอก 5 นาทีได้ระบบ") — operator ไม่ต้อง copy `.env.example` และ artisan key/migrate มือ; การ lock ด้วย marker + `SETUP_COMPLETED=false` override ทำให้ re-run ได้แบบมีสติ | 2026-09-08 |
| DEC-044 | **Prod compose edge routing (implement TASK-INF-002/003)**: (1) websocket location ใช้ path จริงของ Reverb protocol `/app/{app_id}` แทน `/ws` ตามที่ TASK-INF-003 เขียนไว้ (intent เดิม — upgrade + timeout 75s — คงเดิมทั้งหมด); (2) `/storage/` proxy ไป MinIO แบบ **Host passthrough** เพราะ presign signature ของ S3 ครอบ Host header — เปลี่ยน Host แล้ว URL เสียทันที; (3) Vite env (`VITE_REVERB_HOST/PORT/SCHEME`) เป็น build-time — ส่งเป็น compose build args (อ่านจาก env/`infra/.env`) แทนการ bake ค่า fix ใน image; (4) image prod แยกเป็น `apps/api/Dockerfile.prod` (php-fpm, opcache `validate_timestamps=0`, `clear_env=no` + EGPCS, composer `--no-dev`) และ worker/scheduler/reverb ใช้ image เดียวกันผ่าน command override; (5) ตั้งใจ **ไม่ bake config:cache** เพราะ installer (DEC-043) เขียน .env หลัง boot — fpm ต้องเห็น .env ใหม่ทุก request โดยไม่ต้อง rebuild | TASK-INF-003 ร่าง `/ws` ก่อนที่จะรู้ path จริงของ Reverb (`/app/{id}`); Host passthrough เป็นข้อกำหนดของ S3 signature; การไม่ cache config คือ tradeoff ประสิทธิภาพเล็กน้อยแลกกับให้ flow ติดตั้ง DEC-043 ทำงานได้จริงบน prod | 2026-09-09 |
| DEC-045 | **Staging เป็น overlay บน prod compose (ไม่ใช่ไฟล์ copy แยก)**: `infra/docker-compose.staging.yml` ใช้คู่กับ prod เสมอ (`-f docker-compose.prod.yml -f docker-compose.staging.yml`) — image/โทโพโลยี/flow ติดตั้ง (DEC-043) เหมือน prod เป๊ะ เพราะหน้าที่ของ staging คือ mirror prod; ต่างเฉพาะที่จำเป็นต่อการอยู่ร่วม host เดียวกับ dev/prod: project name `banana-chat-staging` (volumes/networks/state แยก), edge `${HTTP_PORT:-8081}` (80 ถูก prod ใช้ และ 8080 เป็นของ docker-desktop บนเครื่อง dev), MinIO console localhost-only 9201, app services bind `apps/api/.env.staging` แทน `.env` (`.env` ของ dev ชี้ Neon/remote Redis ต้องไม่รั่วเข้า staging) ด้วย YAML `!override`, และ `APP_NAME` ติด "(Staging)" ให้แยก admin/mail ได้; deploy vars รวมศูนย์ที่ `infra/.env.example` (gitignored เมื่อ copy) และ make targets ส่ง `--env-file` ให้อัตโนมัติเมื่อมีไฟล์ | ไฟล์ staging แบบ copy ทั้งฉบับจะล้าหลัง prod ทันทีที่ prod เปลี่ยน; compose merge ทำ per-key สำหรับ environment แต่ volumes/ports เป็น list — ไม่ใช้ `!override` จะได้ bind `.env` สองไฟล์ทับ /app/.env เดียวกัน + publish สอง port | 2026-09-09 |
| DEC-046 | **Edge → MinIO ต้องส่ง URI ตรงตามที่ sign ไว้ (แก้ TASK-INF-003/DEC-044 ที่พังตอน deploy จริง)**: (1) bug — `proxy_pass http://$var/` ที่มี variable + URI part จะส่ง URI นั้นตามตัวอักษร (ทุก request ไปถึง MinIO เป็น `/`) แก้ด้วยรูปแบบ `rewrite … break` + `proxy_pass` ไม่มี URI part; (2) ข้อจำกัดของ SigV4 — endpoint ที่มี path (`https://host/storage`) ทำให้ SDK sign path รวม prefix แต่ MinIO ตรวจจาก path ที่มันได้รับ ซึ่งต่างกันเสมอถ้า proxy strip prefix → presigned/Signed request พังหมด ดังนั้น AWS_ENDPOINT สำหรับ presigned ต้องเป็น **host root** และให้ bucket อยู่ใน path (`/orgchat/…`) โดย edge location `/orgchat/` forward URI ตรงๆ (what was signed = what MinIO sees) เก็บ `/storage/` ไว้เฉพาะ unsigned/public-file pattern | พบตอน deploy prod จริง: health storage error + PutObject 400 "unsupported API call at '/'" เมื่อยังไม่ strip ก็ signature mismatch ทันทีเมื่อ strip — สองวิธีเดิมของ DEC-044 (`/storage` + Host passthrough) ใช้กับ S3 signed ไม่ได้จริง | 2026-09-09 (เพิ่ม `livewire` ใน fpm regex — Filament/Livewire assets ต้องผ่าน fpm ไม่ใช่ SPA fallback; เจอด้วย Playwright บน prod: `/livewire/livewire.min.js` ได้ index.html ทำ admin panel ตายหลัง login) | 2026-09-09 |

| DEC-052 | User explicitly expands scope to room video/group video and dm voice calls. Self-host LiveKit, 8-person initial limit, membership-gated signaling and periodic revocation; no Google account integration. | Preserve data ownership and existing chat authorization. Production enablement requires real media/relay validation. | 2026-09-11 |
| DEC-055 | User requests multiple ticket images and Markdown editing. Reuse attachment pipeline with an exclusive ordered pivot, maximum 20 images, versioned replacement and delayed purge; share safe Markdown rendering with toolbar/source editing. Undecodable raster image bytes must fail processing instead of becoming ready; retain the existing HEIC/HEIF passthrough. | Keeps workspace isolation and attachment lifecycle consistent; public URLs are not stored in the body. | 2026-09-11 |
| DEC-054 | User expands calling to public meeting links. Separate workspace-owned meetings from private chat rooms; explicit expiry, opaque link and participant secrets, optional authenticated identity, labeled guests, creator revocation and existing 8-person cap. | External attendees need media access without gaining workspace/chat access. Account identity must be server-derived. | 2026-09-11 |
| DEC-053 | Use user-provided media.gamecoms.net for TURN TLS 443; trusted ACME certificate with automated renewal. Docker bridge uses a bounded UDP relay pool (50000–50099) and scoped host hairpin firewall rules. | Forced-relay testing found that listener ports alone do not carry return media on this Docker/UFW host. Keep SFU HTTP private and verify TLS relay provenance before activation. | 2026-09-11 |
| DEC-051 | Add workspace Kanban per user request (FR-KAN-001..005). Use existing membership, Filament and durable notification feed; Jira-like core ticket fields, comments, history, editable workflow, optimistic conflicts. No Jira integration or full Jira parity implied. | Workspace data isolation and deadline reminders share existing security/delivery boundaries. | 2026-09-11 |
| DEC-050 | Browser sound and unread title per user request (FR-NOTI-007); use server notification eligibility and content-free EVT-063, shared client deduplication. Open mobile conversation drawer on home. Correct overnight DND weekday ownership. | Preserve existing notification preferences and browser autoplay constraints. | 2026-09-11 |
| DEC-049 | **Admin coverage and redesign** per user request: FR-ADM-014 clarifies API-domain administration versus member-owned actions. Extend existing Filament, preserve guard/consent boundaries, audited Notes/Pins moderation and attachment retry; reserve media dimensions to preserve read viewport. | Avoid duplicating the member application or exposing personal AI data by default. | 2026-09-11 |
| DEC-048 | **Room collaboration expansion**: approve §5.16 per explicit user request: Notes, message Pins, workspace directory, rich inline replies/viewers/Markdown, compact web UI, named server-attributed typing and mention-only virtual group AI. Supersedes the specific non-goals/deferrals listed in §5.16. | Notes author/admin edit/delete, shared pins for members, no automatic room-history disclosure; reversible additions and existing AI gates retained. | 2026-09-11 |
| DEC-047 | **Workspace unread summary (FR-READ-003, supersedes DEC-031 total_unread shortcut)**: API-001/API-008 คืน `total_unread` จากข้อมูล unread จริงตามสูตร room list แทนค่าคงที่ 0; badge workspace ใช้ `unread_rooms_count` และไม่นับห้อง muted/ลบแล้ว | พบ production แสดงข้อความใหม่ใน room list แต่ badge workspace ไม่เปลี่ยน; ให้ query ที่ invalidate อ่านข้อมูลจาก server จริง | 2026-09-11 |

---

| DEC-059 | Interpret contradictory camera wording as off by default, matching the request that participants turn it on themselves. Shared renderer handles private/public calls, automatic in-app screen focus and explicit browser fullscreen. Multiple participants may each publish a screen simultaneously. Boost receiving audio 1.5x by default with adjustable gain and peak compression; preserve browser audio unlock. | User-requested meeting usability and louder playback; automatic browser fullscreen is prohibited without a user gesture. | 2026-09-16 |
| DEC-056 | Secret rooms are an expiry feature, not end-to-end encryption, and the client must say so — the server and ordinary backups can still read the room until its deadline. DM and group both accept `secret: true` with an integer `expiry_days` 1–30; `secret_expires_at` is fixed at creation and never editable. The server denies every surface from `secret_expires_at` onward (`410 ROOM_EXPIRED`, realtime/call/media authorization deny, hidden from room list, search and unread) instead of waiting for `ExpireSecretRooms`, so a late or stopped scheduler can never widen access. Secret DMs live in their own `dm_key` namespace (`secret:` prefix): an ordinary DM between the same pair keeps deduplicating unchanged, and a fresh secret DM can reclaim the key once the old row is purged. Presigned attachment GET URLs are capped at the room deadline while the attachment is already bound to a secret room; URLs issued before binding (composer waiting for `attachment.ready`) keep the normal ≤60-minute TTL, so the cap is bounded, not absolute. Cleanup hard deletes room/messages/members/notes through FK cascade and queues the attachment file purge immediately, rather than soft delete plus the ordinary retention window. Expiry outranks both system-admin role and the 30-day moderation restore window: an expired secret room is denied to admins too, and a secret room soft deleted early is still purged at its original deadline. | The user asked for rooms that disappear on their own; promising secrecy we cannot deliver would be worse than promising expiry we can. Enforcing at the deadline rather than at sweep time makes the guarantee independent of scheduler health, and hard delete plus immediate file purge is what "gone" has to mean — at the cost of no moderation recovery after expiry. | 2026-09-16 |
| DEC-057 | Admin-adjustable capacity for group calls and public meetings (`call.max_participants`, default 8, validated 2–50, Filament Settings). Verified against the deployed SFU: LiveKit `CreateRoom` does NOT update `max_participants` of an existing room (requested 2→5, actual stayed 2), so the setting is applied as a creation-time snapshot stored per room call / meeting link (`room_calls.capacity`, `meetings.capacity`, migration backfills 8 and 2 for existing dm calls). Admission checks under the existing admission locks and the SFU `CreateRoom` limit share the snapshot; direct rooms stay capped at 2. Changes apply to new calls/links only — active ones keep their snapshot (documented in the settings field helper), so no disconnects and no admission above what the SFU room actually enforces. Supersedes the fixed 8 in FR-CALL-001/FR-MEET-001. Capacity is an admission bound, not a media/network capacity promise. | Operators need headroom without a deploy; the snapshot keeps server admission and the SFU in exact agreement instead of racing a cacheable setting against an immutable room limit. | 2026-09-16 |
| DEC-058 | Mobile browsers (notably iOS Safari) auto-zoom when an editable control with a computed font-size under 16px gains focus — the 13px chat composer made the whole conversation jump on every tap. Fix: `@media (pointer: coarse)` 16px floor on `input`/`select`/`textarea`/`contenteditable` (desktop typography untouched), viewport meta gains `interactive-widget=resizes-content` so the Android keyboard resizes the layout and keeps the composer visible; pinch zoom stays fully enabled (no `user-scalable=no`/`maximum-scale`). Regression: TC-WEB-071 sweeps visible editable controls for a ≥16px computed size under mobile emulation and asserts the viewport meta never disables zoom. | The zoom trigger is the computed font size, not the CSS source; a scoped floor fixes every editable surface (composer, login, tickets, notes, meeting lobby) without per-component rewrites and without sacrificing accessibility zoom. | 2026-09-16 |
| DEC-060 | **Amend NG5 for public chat visitors only.** A visitor is an external party who reaches exactly ONE support conversation through ONE capability link: no workspace identity, no membership row, no app access/refresh token, no directory, no other room, message or member. Everything else in NG5 stands — there is still no cross-workspace guest user. | The requested feature is a customer-facing support surface; NG5 as written forbids it, and CLAUDE.md forbids shipping against the spec. The bound is stated explicitly so the next request cannot cite this as licence for general guest accounts. Rejected: a real guest user account (needs an identity, a login and a membership — everything NG5 exists to prevent). | 2026-09-16 |
| DEC-061 | **Amend NG6 for one narrow partner API only.** The HMAC-signed partner integration may create, read the status of (never message bodies), close and rotate the link of support rooms it created, within its own workspace. It can never send a message, read a transcript, act as or on behalf of any user, or touch any other API. Bots, webhooks, outbound events and a general integration API remain out of scope. | Same reason and same discipline as DEC-060: amend exactly far enough, state the bound in the decision so it cannot be stretched. Rejected: a `bot` token type on the normal API (would let an external party act as a user, which is what NG6 forbids). | 2026-09-16 |
| DEC-062 | **The brief's Decision C "stored hashed" is amended to encrypted-at-rest.** The partner secret is stored as `Crypt::encryptString` under APP_KEY with a `secret_last4` for display, mirroring `ai_providers.api_key_encrypted`. HMAC verification must recompute `hash_hmac('sha256', canonical, secret)` from the key material, so a sha256/bcrypt digest is mathematically unusable — "HMAC-signed" and "stored hashed" cannot both hold. The property Decision C actually wanted is preserved unchanged: the secret is shown exactly once at issuance and is never retrievable afterwards through any UI, API, export or log (model `$hidden`, no read-back path). The at-rest boundary moves from "DB dump" to "DB dump AND APP_KEY". Consequences that must be implemented, not assumed: a failed decrypt returns 401 `API_KEY_INVALID` with a critical log line, never a 500; and **rotating APP_KEY invalidates every partner secret**, so the APP_KEY rotation runbook must say that all partner keys are reissued. | Stated as a DEC because otherwise the next reviewer "fixes" it back to a hash and silently breaks every integration. The alternative that would preserve a true digest — a presented bearer secret compared by hash — is strictly weaker, because the secret would then travel on every request. | 2026-09-16 |
| DEC-063 | **The 64-hex `code` is the visitor's only credential**, and possession of the link is the identity. No device binding, no per-visitor token in v1: the link must survive being forwarded from the customer's own email or desktop-to-phone, exactly as public meeting links do. Exposure is bounded by `expires_at`, by `no-referrer` / `no-store` / `access_log off` at the edge on both `/support/` and `/api/v1/public-chat/`, by the code never appearing in a query string or channel name, and by API-203 rotate-link, which is the remedy for a leaked URL short of ending the conversation. Accepted consequence: two tabs cannot be told apart and there is no "link already in use" error. | Rejected: a per-device visitor token layered on the code — it breaks the forwarded-link flow the customer controls and adds a second credential to leak, against a threat that expiry, hygiene and rotation already bound. | 2026-09-16 |
| DEC-064 | **Public chat is an isolated bounded context**: its own tables, its own two serializers, its own two channels and its own three controller tiers; no `rooms`, `room_members` or `messages` row is ever created and no `RoomType` case is added. | For an unauthenticated customer-facing surface, structural isolation beats scattered `type != 'support'` guards whose failure mode is a silent leak of internal workspace messages. Because a public chat room is not a `rooms` row, the room list, search, workspace unread, `CallService`, the `room.{id}` channel callback, `RoomPolicy`, `MessageEditor`, `Jobs/NotifyMessage` and the room AI bot need no new branch at all — five independent membership gates would otherwise each have needed one, each with a silent leak as its failure mode. Honest costs, accepted: a second message-write pipeline and a second serializer that can drift from the internal ones, plus new web and admin components instead of reusing `ChatView`/`Composer`/`RoomList`/`RoomResource`. Rejected: `rooms.type='support'` with lazily materialised memberships (O(N) fan-out per visitor message, visitor messages producing zero notifications silently, nobody able to delete a visitor message, and support rooms leaking into the room list, search and the unread badge unless every one of those is excluded). | 2026-09-16 |
| DEC-065 | **Two channels and two serializers with no shared base class.** `private-public-chat.{room_id}` carries the public payload; `private-public-chat-staff.{room_id}` carries the internal one. Both are keyed by the room ULID, never by the code. | A shared base class is precisely how a field added for staff leaks to the customer; keeping internal identity off the visitor channel at the wire level means a serializer bug cannot expose it. Two places to add a field is the intended cost. Channel names are public by construction — they appear in every subscribe frame, in devtools and in failed queued jobs — so the capability code must never be one. | 2026-09-16 |
| DEC-066 | **`public_chat_messages.client_message_id` is NOT NULL with `UNIQUE (room_id, sender_kind, client_message_id)`.** Visitors must supply a UUID (422 otherwise), agents supply one too, and system rows get a server-generated ULID. | No column of the key is nullable, so the Postgres NULL-distinct behaviour that makes a partial index inert for NULL-sender rows cannot arise. Including `sender_kind` stops a visitor from squatting a client id that would replay their own message back to an agent as a 200. | 2026-09-16 |
| DEC-067 | **Feature-off means writes stop and data survives.** Partner create/close/rotate and every agent and visitor write return 503 (partner only after signature verification, so "bad key" and "service paused" are distinguishable); partner status read and visitor GET still answer, the latter with `feature_enabled:false` over a readable transcript rather than an error page. Open conversations are not closed, expired, reassigned or deleted, and re-enabling resumes mid-conversation with no migration. A write already past the gate completes; sockets are not force-disconnected, they simply receive nothing. Filament is unaffected — an admin must be able to read what happened precisely when the feature is off. Public chat has no calls of its own and this switch never touches FR-CALL / FR-MEET. | An externally reachable surface needs a switch whose failure mode is "paused", not "data destroyed". A 503 on the visitor GET was rejected: it turns a paused service into a broken link for the customer. | 2026-09-16 |
| DEC-068 | **The media pipeline is the one deliberately shared surface.** `attachments` + `UploadService` are reused, partitioned by a nullable `public_chat_room_id`, with sibling `createForPublicChat`/`completeForPublicChat` rather than widened signatures, `whereNull('public_chat_room_id')` on internal claims, and the `attachments_owner_chk` CHECK making an unowned attachment unrepresentable. `attachments.uploader_id` becomes nullable. | Forking mime sniffing, extension blocking and size caps would guarantee drift in exactly the checks that matter, and drift in a security check is worse than one partition column with fail-closed guards on both sides. This is also the feature's single point of failure and is covered by dedicated security tests. | 2026-09-16 |
| DEC-069 | **A visitor message never auto-reopens a `done` conversation.** After close the visitor may still read the full transcript, but sending returns 409; any agent may move the room back to `in_progress`, which re-enables sending immediately. | A stale link could otherwise resurrect a closed ticket with no agent seeing it. Returning 404 for a closed room was also rejected: the customer keeps their receipt. | 2026-09-16 |
| DEC-070 | **`WorkspaceScope` is kept on the public chat models AND every Tier-1/Tier-2 query filters `workspace_id` explicitly**, with `workspace_id` denormalised onto `public_chat_messages`. This resolves a conflict inside the accepted design, which argued in one place for removing the scope and in another for keeping it. | §4's own rule already requires every workspace-scoped table to query through the global scope (NFR-SEC-004), and on Tier 3 the scope genuinely protects a `find($id)`. On Tier 2 the room is resolved by `code` before context exists, so the scope is inert there by design — which is exactly why the explicit filter is mandatory and not optional: the scope no-ops silently with no exception and no log when no workspace context is set, so neither mechanism alone is sufficient. Model docblocks must say this. | 2026-09-16 |
| DEC-071 | **The feature ships disabled** (`publicchat.enabled` default `false`). Enabling a customer-facing, externally reachable surface is a deliberate admin act, never a side effect of a deploy. Both numeric settings ship with matching `Settings::ranges()` entries in the same change, because the settings form destructures `ranges()[$key]` unguarded and a missing entry takes down the very page that turns the feature off. | A new externally reachable surface that turns itself on at migration time is a security default nobody chose. | 2026-09-16 |
| DEC-072 | **Browser-executable uploads are refused outright on the PUBLIC CHAT surface only; internal uploads keep the specced SVG behaviour and are protected at READ time.** `App\Domain\Media\InlineSafety` is the one definition and it holds three separate lists that must never be merged. (1) On the public chat surface — API-213 visitor tickets and API-225 agent tickets, i.e. any row carrying `public_chat_room_id` — an upload is refused when `isBrowserExecutable()` matches the DECLARED mime at ticket time or the SNIFFED mime at complete time: the markup family (`text/html`, `application/xhtml+xml`, `image/svg+xml`, `application/xml`, `text/xml`, xslt and the `+xml` structured-syntax suffix) plus script sources, PHP, Flash and whole-page archive containers (`multipart/related`, `message/rfc822`). (2) INTERNAL authenticated uploads keep exactly the floor that already existed — `upload.file.blocked_extensions` plus the always-blocked mime set (html/php/script/flash/archive-container) — and still **accept** `svg` / `xml` / `xhtml`, because FR-MEDIA-004/005 specify precisely that: accept SVG, serve it as an attachment, never inline. Nothing that was blocked before this change is unblocked anywhere. (3) The PRIMARY control is read-time and applies to every stored object regardless of who uploaded it or when: `InlineSafety::s3ResponseOverrides` signs `ResponseContentDisposition: attachment` + `ResponseContentType: application/octet-stream` into every presigned GET for anything outside the short inline **allowlist** (raster image / video / audio), and `UploadController::file` applies the identical predicate plus `X-Content-Type-Options: nosniff` on the local-disk route, so the two paths cannot drift. Disposition is decided by the allowlist and never by a deny list, so a browser-renderable format that ships next year is inert by default rather than dangerous by default. | Read time is the only layer that reaches the objects ALREADY IN THE BUCKET: the extension list and the mime sniff both act at upload time and cannot reach backwards. It is also the layer that has to hold regardless, because the presigned PUT does not sign `Content-Type` — MinIO stores and replays whatever the uploading client chose — and production serves the bucket under the app's OWN origin, which makes a replayed `text/html` or `image/svg+xml` object a same-origin document running with the chat session's cookies. The two `Response*` parameters ride inside the signed query string, so a holder of the URL cannot strip them without invalidating the signature; that is what makes this a control and not a hint. Rejected: the first attempt, which blocked svg/xml at upload time on every surface — it silently changed specced FR-MEDIA-004/005 behaviour, broke a legitimate internal use case, and bought nothing the disposition control does not already provide (objects stored before it remain dangerous either way, which is the whole point). Rejected in the other direction: leaning on read-time alone for the unauthenticated surface, where refusing active content outright costs a promise nobody ever made to a visitor. | 2026-09-16 |
| DEC-073 | **Completed-but-unreferenced public chat attachments are reclaimed after 24 h by a second sweep inside `PurgeExpiredUploads`.** The original sweep matches `status = pending AND expires_at < now()`, but `UploadService::finish()` sets `status = uploaded` AND `expires_at = NULL` — so a completed upload that is never spent on a message matched nothing, in any job, ever. On the internal surface that is untidy; on the public surface it is a resource-exhaustion primitive, because anyone holding one `/support/<code>` link can mint a ticket, PUT the bytes and call complete (10/min under `throttle:pchat-visitor-upload`, up to `upload.file.max_bytes` each) with no account and never send a message. The new sweep takes exactly the rows where `public_chat_room_id IS NOT NULL`, `status` ∈ {`uploaded`, `processing`, `ready`, `failed`}, `created_at` older than `PurgeExpiredUploads::PUBLIC_CHAT_ORPHAN_GRACE_HOURS = 24` and NOT EXISTS in **all four** attachment pivots (`public_chat_message_attachments`, `message_attachments`, `room_note_attachments`, `kanban_ticket_attachments`); the row is hard-deleted together with the original and every derived object. **Guarantee: a referenced attachment is never touched, and an internal attachment is never touched** — "internal" IS `public_chat_room_id IS NULL` (DEC-068), so scoping the sweep to the partition column makes that structural rather than a promise, and the DELETE re-asserts the same four NOT EXISTS clauses so a visitor claiming the attachment mid-sweep (under `claimAttachments`' `lockForUpdate`) makes the statement affect 0 rows and the file survives with its message. `created_at`, never `updated_at`: `ProcessAttachment` writes dimensions and scan results back onto the row, so an attacker able to keep a row being touched could otherwise hold it out of the sweep indefinitely. | The grace period is a class CONSTANT, not an §4.4 setting: FR-PCHAT-033's own rule is that a numeric key added without a matching `Settings::ranges()` entry throws for every admin on the settings page, and this is a storage-hygiene floor rather than a knob an operator has a reason to tune. 24 h is slack for the unhappy paths — a backed-up `ProcessAttachment` queue, a visitor who uploads, closes the tab and types the message the next morning, an agent staging a file before the customer replies — while still bounding growth to one day of uploads per leaked code instead of "forever". Shorter starts eating real customer files; longer stops bounding anything. The sweep lives in `PurgeExpiredUploads` rather than in a new job because that is the scheduled class that actually exists and already owns attachment reclamation, on the same table and the same disk handle — a separate schedule entry is one more thing to forget to register. (§4.3 also names a `PurgeOrphanAttachments` for the internal equivalent; no such class exists under `app/Jobs`, so the reference-counting rule stated there for `public_chat_message_attachments` is carried by the same `whereUnreferenced()` definition this sweep uses. Closing that gap for internal attachments is separate work.) The tick rate is not the bound on an orphan's life — the grace period is. | 2026-09-16 |
| DEC-074 | **A status transition whose two sides project to the same public value emits NOTHING the visitor can observe.** `PublicChatStatus::public()` maps `new`/`in_progress`/`problem` → `open` and `done` → `closed`, so the field-level projection for an `in_progress` → `problem` flag was already perfect — and the mere EXISTENCE of a `status_changed` row rendered at the instant the agent clicked leaked the flag anyway, as a timing side-channel reading "status changed from open to open". Both visitor-facing halves are suppressed, because closing one alone would leave the other wide open: `PublicChatPublicSerializer::visibleToVisitor()` OMITS such a row from API-211 and from the `private-public-chat.{rid}` message frame (omitted, never replaced by a placeholder, and evaluated BEFORE the deleted-row branch so a staff-deleted zero-delta row cannot resurface as a tombstone carrying the same timing), and `PublicChatService::patch()` computes the delta INSIDE the row lock and passes `visitorVisible: false` down to `broadcastRoomChanged()`, suppressing the visitor EVT-081 frame whose `{id, status_public, can_send}` would have been byte-for-byte identical to the previous one. **Staff are unaffected in every respect**: the staff serializer, `private-public-chat-staff.{rid}`, the staff EVT-081 frame and the audit row all carry the true `from`/`to`, because an agent must see who changed what and when and an audit trail with holes is worse than none. Every other caller of `broadcastLifecycle()` (API-202 partner close, API-203 rotate) keeps the default `true` — those genuinely move `status_public` or `can_send`. | Assignment and reassignment never move the visitor projection either, which is why the test is on the projected value and not on "did we write a status row". The resulting permanent gap in the visitor's `seq` sequence costs nothing: the visitor page advances `after_seq` from the highest seq it has RECEIVED and never compares against `room.last_seq`, so it cannot drive a refetch loop. Rejected: emitting a placeholder or a redacted row — it re-leaks the exact timing the suppression exists to hide, in a different shape. Rejected: suppressing on the staff side too, for symmetry — the transition is real and internal, and this is the one surface that must record it. | 2026-09-16 |

| DEC-075 | **`base_url` for an AI provider may be `http://`, and the scheme check now runs in every environment instead of only `production`.** FR-AI-019's guard read `! in_array($scheme, ['https']) && app()->environment('production')`, which did two things at once: it refused http in production, and outside production it refused *nothing* — `file:///etc/passwd` and `gopher://` reached Guzzle untouched. Operators need to point at a provider on their own network that terminates no TLS (a self-hosted gateway, an on-prem appliance), so the scheme set becomes exactly `{http, https}` and is enforced unconditionally: looser in production, strictly tighter everywhere else. The Filament `base_url` field drops `->startsWith('https://')` for the same pair and says so in its helper text, including that the API key crosses an http hop in cleartext. **The private-range lookup is unchanged and still applies to http and https alike** — this decision moves the scheme gate only, never the SSRF gate. One bypass in that SSRF gate is closed in the same commit because http is what makes it reachable: `gethostbyname()` returns an IP literal unchanged, which hit the `$ip === $host` "resolution failed" early return, so `http://10.0.0.1/v1` and `http://169.254.169.254/` skipped the private-range test entirely. An IP literal is now detected with `FILTER_VALIDATE_IP` and checked directly, and only a genuine DNS failure takes the bail-out. | Rejected: gating http behind a new config flag. `ai.allow_private_hosts` already exists for the dimension that actually carries the SSRF risk — where the host resolves to — and a second flag would imply plaintext is the danger being controlled when the reachable target is. An operator pointing at `http://10.1.2.3` on their own LAN must still set `AI_ALLOW_PRIVATE_HOSTS=true`, which is the explicit opt-in the threat model wants, and is unchanged by this decision. Rejected: keeping the environment condition and merely adding http to the array — that would have left non-production accepting `file://`, and the form is system-admin-only in every environment, so there is no reason for the guard to be weaker in one. Plaintext transport remains the operator's call: the field warns, and TLS to a provider inside one's own network is a deployment property this application cannot assert. | 2026-09-17 |
| DEC-076 | **`preview_in_push` is read from the RECIPIENT, and FCM delivery moves to HTTP v1.** Two defects made the push path non-functional and one made it actively wrong. (a) `PushDecisionService::payload()` resolved `preview_in_push` from the `$sender` argument — the message author — so a user's own "do not show message text" setting governed what appeared on *other people's* lock screens and never their own; the internal path now takes the recipient explicitly (`payload(..., ?User $recipient)`), matching `NotifyPublicChatMessage.php` which always did this correctly. The parameter is nullable to keep the existing signature working, and its fallback is "show the preview" rather than "read the sender", so a caller that forgets to pass a recipient degrades to the safe default instead of silently restoring the inversion. (b) `FcmPushSender` posted to the legacy `https://fcm.googleapis.com/fcm/send` with an `Authorization: key=` header while its own docblock claimed to be a v1 sender; that API is decommissioned, so every send failed — and because an unset key short-circuits to a logged no-op, it failed silently. It now targets `/v1/projects/{id}/messages:send` with an OAuth2 bearer minted from a service-account assertion (RS256 via `firebase/php-jwt`, already a dependency, so `google/auth` is not introduced) and cached for just under its hour. (c) The credential was named `FCM_SERVER_KEY` and appeared in no `.env.example`, while Appendix A has always named `FCM_PROJECT_ID` and `FCM_CREDENTIALS_JSON`; config and the example now match the spec. The §10 `android`/`apns` blocks, which the legacy sender never emitted, are now sent, and stub mode logs at **warning** rather than info. | Not new behaviour — the spec described v1 all along (Appendix A credentials, a v1-shaped §10 payload), so this is compliance rather than scope, and no FR text changes. A DEC is filed because the *observable* payload changes: `data` values are now all strings (v1 rejects a non-string anywhere in the map), a dead token is a real 404 carrying `error.details[].errorCode` instead of a 200 with `results[].error`, and each send costs a second HTTP call when the cached OAuth token has expired. Rejected: adding `google/auth`, which pulls a large transitive tree to sign one JWT the project can already sign. Rejected: keeping the sender's setting as a "do not leak my text to others" feature — it is not what the field is named, not what the settings UI implies, and not what the public-chat path does. `TC-NOTI-014` was asserting the inverted behaviour and is corrected; a new regression test pins that a sender opting out cannot suppress a recipient's preview. | 2026-09-18 |
| DEC-077 | **Web Push ships as an installable PWA with an FCM Web service worker, dormant until an operator supplies Firebase credentials.** FR-NOTI-003 has always specified "Service worker + FCM web"; this builds it. Four decisions are worth recording. (a) **FCM Web rather than a direct RFC-8030/VAPID sender**, because `devices.push_token` already stores a single opaque registration token and the server sender is FCM HTTP v1 (DEC-076) — a direct sender would need `endpoint`/`p256dh`/`auth` columns and a second delivery path for one client platform. (b) **The service worker takes its Firebase config from its own registration URL's query string**, not from a build-time template. A worker is a static file at the origin root and cannot read `import.meta.env`; templating it would make `public/firebase-messaging-sw.js` a build artifact. The VAPID key is deliberately excluded from that URL — only the page needs it, for `getToken()`. (c) **No `onMessage` handler.** FCM delivers a push to the PAGE when a window client is visible and to the WORKER otherwise; the visible-tab case is already covered by the EVT-063 websocket alert, so registering `onMessage` would render a second popup for the same message — and the two paths carry different ids, so the dedupe gate could not suppress it. Websocket owns foreground, worker owns background. (d) **Push-only worker: no `fetch` handler, no precache.** A caching worker would have to exclude `/api`, `/broadcasting` and the Reverb socket, and §5.12 asks for no web offline shell. Also lands API-074 focus reporting from web, which had never been sent — the server's "silence a push for the room this device is reading" rule (FR-NOTI-002) was therefore dead for web clients. | **The iOS constraint is a platform rule, not a defect, and is surfaced in the UI rather than hidden**: web push on iPhone needs iOS 16.4+ **and** the site added to the Home Screen; in an ordinary Safari tab `Notification` does not exist at all. `webPushStatus()` returns a distinct `needs-install` for exactly that case so the panel can give the one instruction that helps, instead of "your browser is unsupported", which would be both wrong and a dead end. Everything is inert without `VITE_FIREBASE_*`: `isWebPushConfigured()` gates every entry point, the Firebase SDK is a lazy `import()` so it stays out of the initial bundle, and the worker registers but initialises nothing. Rejected: `vite-plugin-pwa`, which owns the worker lifecycle and pulls in Workbox precaching we explicitly do not want. Rejected: deriving the device id from the session — a device row is per browser profile and must outlive logins, so it is a `localStorage` id that degrades to a per-page id when storage throws (Safari private mode) rather than refusing to register. | 2026-09-18 |
| DEC-078 | **Calm Banana web chat (PLAN_ASTRA)**: scoped chat styles; full-width mobile conversation with Back; searchable two-line room rows and All/Unread; neutral timeline/pale-yellow outgoing bubbles; one labelled modal action menu (bottom sheet on mobile), delete confirmation; per-user/workspace/room message+pixel anchors, single-flight history, session-local new-arrival count, explicit latest/return controls. Read-receipt visibility/focus/anchor-mode gates remain authoritative. No API/schema change. | Fix visual clutter and invisible toolbar layout; protect reading position from incoming messages and changing content heights. Native app, authoritative first-unread landing, and customer/device acceptance remain separately tracked in PLAN_ASTRA. | 2026-09-19 |
| DEC-079 | **AI Assistant (`/ai*`) joins the DEC-078 chat shell — one sidebar, not two.** AppShell renders `AiConversationList` (styled like RoomList: `bc-conversations`/`bc-room-row`, real `NavLink`s) in place of `RoomList` when the route is `/ai*`; the pane (`AiChatPane`) reuses the shell's `bc-message`/`bc-message-bubble`/`bc-composer` classes instead of a separate Tailwind-only layout. Search (FR-AI-020) and all send/regenerate/edit-resend/version-switch/share behaviour (FR-AI-003/004/009/015/018) are unchanged. FR-AI-007's memories toggle becomes a real route, `/ai/memories`, deep-linkable and riding the same mobile is-conversation/is-chat-list machinery as `/ai/:id`, instead of client-only Zustand state. No API/schema change. Public Chat's staff queue (`/public-chat`) is explicitly out of scope: it is a full-width filterable table by its own design, not a sidebar+list surface, and restyling it is a separate slice. | Customer asked for the redesigned chat UI applied everywhere a chat list appears. The memories toggle was changed to a route because, as client-only state, tapping it at `/ai` on a phone left the panel unreachable: `.bc-chat-shell.is-chat-list .bc-main{display:none}` hides the outlet there and toggling a flag changes no AppShell class, so nothing else showed the panel — the same failure mode independently found and fixed for `AiConsentDialog` (now portaled to `document.body`, matching `MessageItem`'s existing dialog pattern) earlier in the same pass. A route sidesteps the whole class by construction rather than adding a third coupled flag to AppShell's `conversationOpen`/`listOpen`/`sidebarOpen`. | 2026-09-19 |
| DEC-081 | **Amend NG3 for one narrow path only: an owner/admin-issued, single-use, 24-hour-expiring invite token that lets exactly one new person create an account and join that specific workspace as `role=member`.** There is still no general public sign-up page, no SSO/OAuth, and no way to create an account without a valid, unexpired, unused, workspace-scoped invite token minted by that workspace's owner or admin (§6.1). The token is consumed atomically (`lockForUpdate()` inside one transaction, re-checked against `used_at`/`revoked_at`/`expires_at` after the lock — proven race-safe with genuinely concurrent HTTP requests, not just sequential test calls) so a race can never create two accounts from one token; the issuing owner/admin can revoke an unused token before it's scanned. The invite token itself is hashed (sha256, like access/refresh tokens) rather than stored plaintext (unlike `public_chat_rooms.code`, DEC-063) — this credential creates a real account, so it gets the stronger treatment. | Requested feature: owner/admin needs to onboard new people without going through the System-Admin-only Filament panel (FR-ADM-002/FR-ADM-005), which today is the only way an account or workspace membership can be created (§6.1: `assign user เข้า ws` = Ⓢ only). The bound is stated explicitly so this cannot be read as license for open registration — the token must be admin/owner-issued, workspace-scoped, single-use, and time-limited. Usernames created this way must satisfy §4.1's `[a-z0-9._-]{3,32}` format (not merely `max:64` like the legacy login/admin-creation paths, which predate that rule and were left as-is rather than retroactively tightened). Rejected: token issued without expiry (a leaked QR image would stay exploitable indefinitely); redemption creating a session without letting the invitee pick their own password (worse UX, and account recovery would need another admin-mediated step). | 2026-09-21 |
| DEC-082 | **System admin can upload/remove an installation-wide logo (`branding.logo_path`), and the browser tab title now shows the active workspace's name instead of a hardcoded product name.** Logo: a new `FileUpload` field on the existing System settings page (FR-ADM-009), stored on **local disk** — deliberately not the `public`/S3 disk, since this installation's `/storage/` route proxies MinIO (a `Storage::url()` on `public` would 404) and the per-workspace `Attachment`/`WorkspaceScope` pipeline has no meaning for a system-wide asset with no owning workspace. Served through two new PUBLIC (pre-auth) endpoints, `GET /api/v1/app-config` and `GET /api/v1/branding/logo` (API-234/235), since the mark must render on `/login` and the public `/join/:token` page before any session exists; the served URL is cache-busted by the setting row's own `updated_at` so it can be `Cache-Control: immutable`. Falls back to the built-in Banana mark on missing config OR image-load failure. **Title**: `unreadTitle()` (packages/chat-core) keeps FR-NOTI-007's unread math completely unchanged — N is still the SUM across every one of the user's workspaces — and only swaps the trailing label: the active workspace's name when one is selected (`(7) TryCatch`), the product name with no active workspace or logged out (`(N) Banana Chat` / bare `Banana Chat`). No admin-configurable app *name*, no favicon change — both explicitly out of scope for this pass; **partially closes OQ-010** (§17.1 — the logo/icon half; app name and color remain open). | Requested feature. UX/UI designed and reviewed with Codex CLI across three rounds (design brief → implementation review → final confirmation), which is also how a real functional bug was caught before shipping: the FileUpload field's Livewire state was never cleared after a successful save or logo removal, so an already-consumed (and by then possibly deleted) upload path could get written straight back into `branding.logo_path` on a later, unrelated Save — fixed by explicitly clearing that field's state in both `save()` and the `removeLogo` header action, with a dedicated regression test (TC-ADM-083) reproducing the exact sequence. Codex also caught a visual regression of its own recommendation: an early pass only turned the *inner* 32×32 logo slot white, leaving the outer 40×40/42×42 button's existing yellow background as a visible ring around an uploaded logo — fixed with a `:has(.bc-logo-mark.has-logo)` rule so the whole tile goes white, yellow reserved strictly for the built-in fallback. | 2026-09-22 |
| DEC-083 | **Forward (FR-MSG-011) leaves the Appendix C parking lot, Telegram-style: a forward is a NEW message sent by the forwarder that carries the original author as `forwarded_from`, with its own copies of every file.** (a) **Copy bytes, not rows**: an attachment can belong to only one message (FR-MSG-002) and five purge paths (message delete, moderation, secret-room expiry, room tools, kanban) delete by that row's `storage_key` + `derived` keys; sharing a row or a key would let deleting the source — or its secret room expiring — destroy the forwarded file. Each copy gets new objects (server-side S3 copy) under a new row owned by the forwarder. (b) **Metadata is written in the INSERT**, not after (unlike API-111 AI share), so the EVT-010 payload already carries `forwarded_from`; only that derived field is serialized, never raw `metadata`. (c) **No edit of forwards** (`MSG_NOT_EDITABLE`), **no mentions, no AI-bot trigger** from forwarded bodies. (d) **Secret rooms**: out is refused, in is allowed. (e) **Per-target commit**: each target is its own API-040 write transaction; no outer transaction spanning rooms (would take several room locks in arbitrary order and deadlock against normal sends). Failures after validation are reported per room in `failed_room_ids`. | Customer request 2026-09-26 ("forward like Telegram, keep the original sender"). Rejected: sharing attachment rows (breaks every purge path); forwarding by reference/link to the source (non-members of the source room cannot read it); letting forwarders edit (attributed fabrication); a chat-core outbox path (forward is an online action with no optimistic row in the current room, and N×M copies would need N×M outbox entries). Web UI forwards one message to many rooms; the API already accepts up to `message.forward_max_messages` for a later multi-select mode. | 2026-09-26 |
| DEC-084 | **The room bot's history (FR-AI-021) is a background transcript in the system prompt, and the mention is the only `user` turn.** Each earlier line is `Name: text`; the bot's own replies are `You (AI): text`; the block is headed as already-handled context the model must not reply to, summarise or comment on unless the question refers to it. The system prompt also tells the model the room talks about many unrelated things and it must answer only the addressing message. Budget and exclusions (deleted, system, attachments, memories) are unchanged. **1.16.2 follow-up:** the cap default drops 20 → 10 (`ai.room_bot.history_messages`, still admin-editable 0–200), and the bot's own **notices** (consent required, quota, busy, unavailable, failed, empty) are no longer context: new ones carry `metadata.bot_notice=true` (never serialized to clients), rows from before that are matched by exact text; a cut-short answer keeps its words but loses the trailing `[Answer truncated…]` / `[AI could not complete…]` note. | Customer report 2026-09-26: in a busy group the bot "talks all messages" — asked `@ai check credit`, it replied to the flood small talk, a flooding question and the credit request in one answer (staging room `01m2snbwrt…`, seq 245). Measured on staging: every recent mention reached the model as 17–20 unanswered `user` turns with 0–3 `assistant` turns between them, so "answer the last message" in one line of system prose lost to twenty questions. Rejected: keeping per-line turns with a stronger prompt (models still treat each `user` turn as addressed to them); dropping history (FR-AI-021 exists so follow-ups work). 1-1 AI chat (FR-AI-005) was checked and left unchanged: its history strictly alternates user/assistant (0 adjacent user turns, 0 failed replies on staging and prod). | 2026-09-26 |
| DEC-085 | **The room bot keeps a rolling per-room summary (`ai_room_summaries`) of lines it was already sent, injected above the raw lines as background.** When a mention's window is full (`count == ai.room_bot.history_messages`, cap ≥ 4), `CompactRoomContext` rolls the oldest half of *that mention's transcript* into the summary (non-streaming call on `memory_model`, clipped by the token estimator to min(1500, 15 % of input budget); the builder re-clips to 20 % of the current provider's budget). Raw lines then start after `up_to_seq`, so nothing is sent twice. **Consent scope**: only lines already sent in a mention transcript are summarised — no backfill of older history — and only the version that was sent (a line edited after the mention is skipped); the job re-runs the mention's `AiGate` (AI on, workspace allowed, requester consented). **Never outlives its sources**: no summary for secret rooms (they expire), or with `summary_enabled=false` or `history_messages=0`; the row is deleted when a covered message is edited or deleted (Message `updated` hook), when the room is soft-deleted (Room hook), by FK cascade on hard delete, and — as a backstop for writes that skip model events — by the builder and by the job before sending, both comparing covered rows' `deleted_at`/`edited_at` against `source_read_at`. Setting `ai.room_bot.summary_enabled` (default true). | Customer asked for the room bot to follow context like ChatGPT/Claude without drowning in it (2026-09-26); a summary lets a follow-up reach back past ten lines at a fraction of the tokens. Reviewed adversarially by Codex (8 findings; 7 fixed, all with mutation-tested regressions). **Accepted limits**: an edit/delete that lands while the summary call is in flight cannot be recalled from the provider (identical to the bot's existing raw-history behaviour); a compaction dispatched while another for the same room is still queued is dropped (`ShouldBeUnique`), which only narrows the summary. **Future work must keep this true**: `workspaces.message_retention_days` exists but nothing purges by it yet — whoever builds that purge must also drop summaries whose range it touches. Rejected: backfilling older history on first use (sends content the room never saw sent); sharing one timestamp across merged ranges without re-validation (either leaks or falsely invalidates). | 2026-09-26 |
| DEC-080 | **DEC-078's rail/sidebar/workspace chrome is AppShell's persistent frame, not a chat-surface concern, and now applies on every authenticated route** (`/`, `/rooms/*`, `/ai*`, `/search`, `/members`, `/meetings`, `/board`, `/public-chat`): rail (64px desktop / 56px tablet+mobile, `#25332e`), sidebar (336px ≥1200px, 280px 768–1199px, white background, `Banana Thai` font), workspace header spacing and the sidebar footer's hidden trailing icon move from `.bc-chat-shell` to `.bc-app` in `chat.css`. Only the five `--chat-*` custom properties move with them — never the `color: var(--chat-ink)` declaration DEC-078 paired them with, which would otherwise bleed into every non-chat page's main content. Pane styles (chat header, timeline, bubbles, composer, the mobile is-conversation/is-chat-list list↔detail switch) stay `.bc-chat-shell`-only: non-chat routes keep index.css's existing absolute-overlay drawer and `.bc-outlet{overflow:auto}` on phones, which the two-pane chat mechanics would break. No JSX/AppShell change; no API/schema change; `/public-chat`'s staff queue table itself is unchanged, only the sidebar frame around it. | Customer noticed the redesigned rail/sidebar on `/`, `/rooms/*` and `/ai*` but not on the five content pages, since AppShell always renders the rail+sidebar regardless of route while DEC-078 scoped its restyle to `chatSurface` routes only. Rejected: widening AppShell's `chatSurface` flag instead of rescoping CSS — `chatSurface` also gates `.bc-chat-shell .bc-main/.bc-outlet{overflow:hidden}` (would break scrolling on `/board`, `/meetings`, `/members`, which rely on index.css's `.bc-outlet{overflow:auto}`) and `.bc-chat-shell .bc-sidebar-shade{display:none}` (would remove the mobile drawer shade those same pages need) — the chrome and the pane mechanics needed independent scopes, not one shared flag. | 2026-09-20 |
| DEC-086 | **Background survival: a dropped connection must rejoin, not hang up (FR-CALL-009).** (a) **Token lifetime**: participant join tokens (calls and meetings) are issued with `calls.token_ttl` (default 6 h, `CALLS_TOKEN_TTL`); admin/API-to-SFU tokens keep the historic 60 s. This does not weaken revocation: nginx `/_call_auth` → `authorizeMedia` re-checks `participantAllowed` (DB membership/`left_at`/session) on every `/rtc` connect, so a revoked participant is 403 even with an unexpired token. (b) **Disconnect triage**: only terminal `DisconnectReason`s (CLIENT_INITIATED, ROOM_DELETED, PARTICIPANT_REMOVED, DUPLICATE_IDENTITY, or the call already ended server-side) call `leaveCall()`; everything else (JOIN_FAILURE = livekit-client's "server unreachable", USER_REJECTED = expired-token 401, signal close, network change, server shutdown, unknown/undefined) triggers an automatic rejoin that fetches fresh credentials via the new `refreshCredentials` prop (`joinCall` — idempotent per session; meetings resume the same `participant_token` so no duplicate participant and the rotated secret is re-stored so Leave keeps working) and connects a new `Room` with 1 s/2 s/4 s/8 s backoff, max 6 attempts, retried immediately on tab-visible/pageshow/online, with a non-blocking "Reconnecting…" header status; classification/backoff/give-up/`isMobileBrowser` live in `packages/chat-core` as pure functions. (c) ~~**Mobile audio**~~ SUPERSEDED by DEC-094 (it made phone calls quiet): on iOS/Android browsers MediaPanel does not create the AudioContext/webAudioMix at all (the OS suspends it in the background, silencing the FR-CALL-008 boost chain) — playback falls back to plain `<audio>` with the existing 100% ceiling; desktop keeps the boost and resumes an interrupted context when visible. (d) **Keepalive**: Media Session registration (metadata, `hangup`/`togglemicrophone` actions), screen Wake Lock while visible, `navigator.audioSession.type = 'play-and-record'` (Safari 16.4+), and OS-muted microphone restoration on return that never fights a user mute (local mic mutes tracked via `RoomEvent.TrackMuted`). | Users joining calls/public meetings from mobile web lost the call whenever they switched apps for >60 s: `MediaServer::token()` hardcoded `exp = time()+60`, so livekit-client's automatic reconnect was 401'd by `auth_request /_call_auth` before reaching the SFU, `RoomEvent.Disconnected` fired, and MediaPanel treated every disconnect as a hang-up. Verified in livekit-client 2.22.3: the SDK swaps in a server-pushed `refreshToken` (`onTokenRefresh`/`TokenRefreshed`) and reuses it on resume, but that only helps while the signal connection is alive — a frozen background tab receives no refresh, and the reconnect itself still has to pass nginx with the stale token, so the client must be able to fetch fresh credentials itself and the token must outlive a background stint. Rejected: extending the 60 s ttl to admin tokens as well (the Twirp credential is long-lived server-side, no reason to widen it); an infinite rejoin loop (bounded at 6 attempts, then the normal hang-up path runs); a silent-audio hack loop to dodge backgrounding (unnecessary once Media Session registration + play-and-record audio session are in place); any OS cannot be forced to keep audio alive — this keeps audio alive "as long as the OS allows" and rejoins automatically when it cannot. | 2026-09-30 |
| DEC-087 | **Privacy mode (FR-NOTI-008 masked notifications + FR-NOTI-009 app lock): a per-user, SERVER-STORED `user_notification_settings.privacy_mode` boolean, plus a dedicated hash-check endpoint API-236 `POST /me/verify-password` (auth+account.active only, NOT `password.fresh`, limiter `verify-password` 8/min per user id+IP, 204 / 422 `INVALID_PASSWORD` / 429, zero token side effects — never through `LoginAction`, which bulk-revokes the user's other sessions; the password value is never logged).** While on, every server-built notification for that RECIPIENT is content-free on every OS-visible / lock-screen / cross-app surface: title "Banana Chat", body = one generic line by kind in the recipient's `users.locale` (th default), no room/sender name, avatar or text in any FCM sub-block — the payload builders mask BEFORE `FcmPushSender`, so `notification`, `android`, `apns` alert, `webpush.notification` and the `data` title/body copies are all covered by construction (no avatar/image field exists in any current payload; the §10 `sender_avatar` sketch was never implemented). Opaque `data` ids (room_id/message_id/seq) and `collapse_key` stay for deep-link routing and grouping. In-app feed rows created while the flag is on store no snippet/room_name/ticket title. `preview_in_push` keeps its own narrower behaviour when privacy is off (generic body; title and the group sender prefix unchanged) — privacy mode is a strict superset. Wording lives in one place (`PrivacyMasker`) and the client renders the same strings. Masking covers every OS-visible / lock-screen / cross-app surface: push title/body, desktop popups, tab title and app-switcher cover. In-app notification-centre actor names on mention/added rows and incoming-call banner caller/room names on web and mobile are intentionally not masked: these render inside the unlocked app and are behind the web app lock by design. Withholding snippet/room/ticket text from new feed rows is defence in depth. Native Expo has no app lock, so its in-app surfaces remain unprotected; address these alongside the mobile app-lock follow-up. Explicit attachment-picker exception (DEC-087): a single-use exemption is granted only by a trusted (`isTrusted` plus active user activation) click on an app-owned file input, capped at 60 seconds, consumed by change/cancel/expiry or the first return; synthetic events never grant it (TC-AUTH-PRIVACY-004, TC-WEB-PRIVACY-019/020). Cost: an unlocked user who opens the picker and switches apps can return within that window without re-entering the password. Mobile native pickers hide the page; interrupting the user’s own upload with a lock is worse than this bounded single-use window. The app-switcher cover still applies. **Honest limits**: the app lock is a client-side shoulder-surfing/curiosity guard, not encryption — someone with devtools or the unlocked device profile can bypass it, and the localStorage `bc.privacy_mode` flag is a convenience cache, not a secret; OS notification history stored before the flag was turned on is not rewritten; masking applies only to notifications generated after the flag is on (feed rows created earlier keep their stored snippet); the native Expo app gets masked pushes for free (they are server-built) but has NO app lock yet (follow-up). | Requested feature (2026-09-30). Server-side storage is forced by the transport: push title/body are BUILT on the server (`PushDecisionService` / `NotifyPublicChatMessage` → `FcmPushSender`), so a per-device flag could never mask what the server already decided to say. The RECIPIENT's (never the sender's) setting governs — the same inversion class as DEC-076 (`preview_in_push`), guarded by TC-NOTI-046. **Rejected**: a per-device-only privacy flag (cannot mask server-built push text — dead on arrival); reusing `POST /auth/login` for the lock's password re-check (login goes through `LoginAction`, which bulk-revokes the user's other sessions — a lock screen that logs out every other device is a bug, and the `login` limiter keys on username, so the lock could also be used to lock the real owner out of their own account); masking inside `FcmPushSender` alone (the in-app feed and NotificationAlert surfaces would keep leaking, and wording would fork per transport). The limiter keys on user id + IP because the caller is already authenticated: it bounds password guessing by someone holding an unlocked device profile without giving one shared-IP office a single joint budget. | 2026-09-30 |
| DEC-088 | **Profile photos (FR-PROF-006): GIFs are kept byte-for-byte, stills are cropped on the client, avatar URLs are hour-stable, and PATCH /me validates ownership.** (a) A GIF original is never re-encoded (server thumbs are only its first frame for `sm`/`md`; `animated` = signed original) — any canvas/ImageMagick pass would flatten the animation, so the circle centre-crops it at display time instead. (b) Stills are cropped to a square and re-encoded to ≤1024 px webp in the browser, so the server keeps one thumbnailing path and never has to store crop metadata. (c) Avatar URLs are signed with an expiry rounded to a fixed boundary (start of hour + 2 h), so every URL is valid ≥1 h and byte-identical across refetches in the same hour — no re-download, no flicker on every list refresh. (d) No avatar URL is ever put in a push/FCM payload, so DEC-087's "no image field in any push" proof stays true. (e) `PATCH /me` accepts only the caller's own ready `kind=avatar` attachment (`422 AVATAR_INVALID`, identical for not-found and not-yours) — before this, any ULID was stored, letting a member point their avatar at someone else's private attachment and have it signed to everyone. (f) Workspace fan-out is `user.updated {user_id}` (EVT-087, superseding EVT-022's `{user}` payload): no URLs or names on the socket; clients refetch. | Requested feature (2026-09-30): every member should be able to set their own photo, still or animated. **Rejected**: server-side GIF cropping (loses animation or needs a frame-by-frame pipeline); storing crop rectangles and cropping at render (every client would have to reimplement it); per-request signed URLs (a new string per refetch defeats the browser cache); URLs in the realtime payload (would leak to every socket and expire in client caches). | 2026-09-30 |
| DEC-089 | **Call/meeting avatars travel in the LiveKit join token's `metadata` claim (FR-PROF-007).** The token already carries identity and name to every participant through the SFU, so `{"avatar": {...}\|null}` rides along: every client sees every participant's photo, including unauthenticated public-meeting guests who cannot call member APIs, with no new endpoint and no per-participant lookup. The metadata holds only the avatar (no user id/email). Signed URLs inside the token are minted to outlive the token (`calls.token_ttl` + 2 h, still hour-rounded) so a photo never 403s mid-call. The call list/ringing object adds `caller_avatar` / `peer_avatar` for the banner and the DM header. Clients parse the metadata defensively (`parseParticipantAvatar`: never throws, absolute http(s) only) because it is peer-visible, and re-read it on `ParticipantMetadataChanged`. **Limit**: a photo changed mid-call shows after the next reconnect/rejoin (FR-CALL-009 re-issues the token), not instantly. | Requested feature (2026-09-30): photos should appear in calls and meetings too. **Rejected**: a new "participants' avatars" endpoint (guests are unauthenticated and every join/leave would refetch); LiveKit `attributes`/`setMetadata` from the client (a client could spoof anyone's photo); pushing avatar changes into live rooms via the server SDK (extra SFU writes for a cosmetic update). | 2026-09-30 |
| DEC-090 | **Group photo is an owner/admin action, validated like a profile photo (FR-PROF-008).** The pre-existing `PATCH /rooms/{id}` stored any ULID as `avatar_attachment_id` (same hole DEC-088 closed for users: it could point a group at another user's private file) and let every member change it under the default `who_can_edit_info=everyone`. A group picture is the group's identity, so changing it requires room owner/admin (incl. workspace admins) independent of `who_can_edit_info`, which keeps gating name/description only; the check applies only when the id actually changes. The id must be the actor's own ready `kind=avatar` upload (opaque `AVATAR_INVALID`). `avatar {sm, md, animated}` is added to every room payload via the batched `AvatarUrls` (hour-rounded signed URLs, DEC-088); the `room.updated` broadcast stays URL-free and the system message `room_avatar_changed` makes other members' lists refetch. No avatar in push (DEC-087). The old photo is not deleted inline — `PurgeOrphanAttachments` reclaims it after 24 h once nothing references it. **Superseded in part by DEC-092: the owner/admin-only gate was dropped; the own-ready-avatar validation stands.** |
| DEC-091 | **System messages broadcast live; call start is announced as one (FR-CALL-010).** `SystemMessageWriter` used to write the row and stop, so `member_added`, `room_renamed`, `room_avatar_changed`… only appeared after a refetch/gap-fill. It now runs the same post-commit fan-out as user messages (`MessageWriter::fanOut`: EVT-010 + EVT-015 per member), deferred with `DB::afterCommit` so a caller's outer transaction (`CallService::start`) never announces a row that rolls back. Still no push for system rows (the call already rings via `notification.alert`). `call_started` stores ids only; whether the call is live is derived client-side from `GET /calls` + `call.changed`, so no `call_ended` row is written — three end paths (end/leave/reconcile) would otherwise each need one. Room-list preview text for system rows lives in one place (`SystemMessageWriter::preview`). |
| DEC-092 | **Any group member may rename the group and change its photo (FR-ROOM-007, FR-PROF-008).** DEC-090 made the photo owner/admin-only independent of `who_can_edit_info`; the product now wants a group's identity to be editable by everyone in it, like the name already was. `assertCanChangeAvatar` is removed: name, description and photo all go through `assertCanEditInfo` — open to every member by default (`who_can_edit_info=everyone`), and the existing `who_can_edit_info=admins` setting stays as the opt-in lock for both (room admin+/ws admin only; members get `403 ROOM_FORBIDDEN`). The own+`kind=avatar`+`ready` check on the id (`422 AVATAR_INVALID`) is unchanged, as are the system messages (`room_renamed`, `room_avatar_changed`, sender = the member who did it) and the URL-free `room.updated`. Web adds a "Rename group" dialog (menu ⋯) and shows the photo controls to every member of a group unless the room is admins-only; the client reads `room.settings.who_can_edit_info` from `GET /rooms/{id}`. Trade-off accepted: any member can now replace or remove the photo and rename the group; the audit log (`room.updated`) and the system message record who. |
| DEC-093 | **A workspace owner/admin (or system admin) may rename the workspace and change its photo (FR-WS-004).** FR-WS-004 always listed "แก้ชื่อ/รูป workspace" and API-013 was reserved, but nothing implemented it and workspaces had no photo in any payload. Gate = `RoomPolicy::isWsAdmin` semantics (workspace owner/admin of the header workspace, or `is_system_admin`), error `403 WS_FORBIDDEN`; a plain member, or an admin of another workspace, is refused. Name: 1–100 chars, trimmed; the slug never changes (it is the routing header). Photo: the same ownership proof as DEC-088/090 (`AvatarUrls::assertOwnReadyUpload` → `422 AVATAR_INVALID`), `null` removes it; the existing `workspaces.avatar_attachment_id` column is reused and the orphan purge already honors it. Only real changes broadcast URL-free `workspace.updated` (EVT-088) and write audit `workspace.updated` with `context.fields`; no system message since a workspace has no timeline. `avatar {sm, md, animated}` is added (additive) to every workspace payload. Web: `currentWorkspace` was a frozen snapshot of `/me/workspaces`, so `applyWorkspaces` re-points it by id after each refetch while keeping the old object identity when nothing visible changed (Echo effects depend on it). Trade-off accepted: Expo receives the type but has no editing UI yet; other workspaces' sidebars update on the next refetch (only the current workspace channel is subscribed). |
| DEC-094 | **The Web Audio boost graph is back on phones; the `<audio>` element is only the fallback while the AudioContext is not running (FR-CALL-008/009; supersedes DEC-086(c)).** The AudioContext is created on every browser and the Room uses `webAudioMix` everywhere, so a phone gets the same 150% default and 0–300% slider as desktop. `useCallPlaybackFallback` (MediaPanel, pure decision `shouldPlayViaMediaElement(context.state)` in chat-core) un-mutes every remote track's attached `<audio>` element (volume 1, `play()`) whenever the context state is not `running` and re-mutes it when it is, driven by `statechange`, `visibilitychange`, `pageshow`, `TrackSubscribed` and a 1 s safety sync. `isMobileBrowser` is deleted (no caller left). Consequence: while a phone is backgrounded or locked-out of audio, playback is plain and at most 100%; on iOS `element.volume` is a no-op, so there the slider has no effect in that fallback. | Users reported phone call audio quiet from 2026-09-30, the day DEC-086(c) stopped creating the AudioContext on mobile and capped playback at 100% (from 150% default / 300%). livekit-client 2.22.3 mutes the element when webAudioMix is on and `setAudioContext(undefined)` does not unmute it, and `options.webAudioMix` is read at construction, so swapping the graph per visibility would give silence, then double playback; toggling `element.muted` on the one condition that actually silences the graph is the only switch that is safe in both directions. Deciding from the context state (not the user agent) covers a not-yet-unlocked context and any browser that suspends in the background. Rejected: swapping with `setAudioContext` per visibility (above); keeping DEC-086(c) (the regression); reverting DEC-086(c) with no fallback (reopens background silence). Not certifiable here: whether a physical phone keeps the element playing after the OS suspends the context, and how soon iOS reports `interrupted` (OQ-018 stays open). If phones are still quiet after this, the next suspect is `navigator.audioSession.type = 'play-and-record'` (DEC-086(d)) routing to the earpiece. | 2026-10-06 |
| DEC-095 | **Closed-app ringing push for 1-to-1 calls, web/PWA first (FR-NOTI-010, FR-CALL-001; amends DEC-RING-001).** Calls only ever produced the in-app EVT-063 alert over Reverb, so a closed/backgrounded PWA never rang. Now `CallService::start` queues `NotifyIncomingCall` (DM only, after commit, same eligibility gate as the alert) that pushes via FCM to the callee's devices every 10 s for the 60 s window; the same `tag` + `renotify` re-alerts instead of stacking and `requireInteraction` keeps it on screen; a quiet `call_missed` push with the same tag replaces it when the call ends unanswered (`NotifyMissedCall`, 3 s after the end; skipped on decline/answer/connect). **Why repeat instead of a silent cancel push:** a data-only push is unreliable on Chrome (userVisibleOnly) and iOS; a visible same-tag replacement is not. Cache (not Redis) idempotency, per-device keys. TTL 60 s on webpush/android/apns so a dead ring is never delivered late. Call pushes omit `badge`. Privacy mode masks (new `PrivacyMasker` kind `missed_call`). **Out of scope / honest limits:** no looping ringtone (web push cannot), iOS = installed PWA + one chime per push, no Answer/Decline action buttons, no group-call ring, no native Expo/CallKit ringing, real-device behavior of repeated `renotify` unverified until a phone with notifications enabled is tried. No new endpoint, no schema change, no new env. |
| DEC-096 | **Add members to a group from the web, with type-to-search (FR-ROOM-004).** The API (API-023, gate `who_can_add_members`, `ROOM_FULL`, rejoin, system message, notification) already existed; only the UI was missing. Decisions: (1) one new optional query param `room_id` on `GET /members` adds `in_room` per row — chosen over fetching the roster client-side because the roster endpoint caps at 100 per page while a group may hold 500, and over *hiding* members already inside because a search for someone in the group would then look broken; the caller must be an active member of that room (else 403 `ROOM_NOT_MEMBER`), so the flag cannot be used to probe other rooms' rosters. (2) Search is server-side `q` (debounced 250 ms) over the existing directory, cursor "load more"; selection is a client-side set that survives new searches, capped at 100 per request (the API's `max`). (3) Entry point is the ⋯ room menu, group rooms only, hidden from plain members when `who_can_add_members=admins` — the server remains the real gate. (4) No schema change, no new endpoint, no new env. **Limits:** web only (mobile app not covered); the adder's header `member_count` updates at once, other members' on their next room fetch (no web listener for EVT-004); the added person's chat list gets the room live through the `member_added` system message's per-member `room.activity` fan-out, not through EVT-004 (they are not subscribed to the room channel yet); no "invite by link". |
| DEC-097 | **The "member added" line names who was added (FR-ROOM-004).** It read "{actor} added a member" because the client looked for a `username` the server never wrote. `SystemMessageWriter::memberStubs` now snapshots `members:[{id, display_name}]` into `system_event` for POST /rooms/{id}/members and for group creation (ids and names only, no URLs). Web renders `{actor} added {name, name, ...}` (full list, actor omitted since creation lists the creator). Rows written before this keep `user_ids` only and render "added N members" (or "a member" for one) — no backfill. A later rename does not rewrite the line (snapshot, like `room_renamed`). English wording, as the other system lines. |
| DEC-098 | **Message reactions (FR-MSG-012) leave the Appendix C parking lot, Telegram-style.** (a) **One reaction per user per message**; a new emoji replaces the old, tapping your own removes it (Telegram free tier) — the existing `message_reactions` table (PK message_id,user_id,emoji) is reused with NO migration; the one-per-user rule is enforced in the write path under a `lockForUpdate` on the message row, which also serialises the 20-distinct cap check. (b) **Presets are a client constant** (`REACTION_PRESETS`: 👍 ❤️ 😂 😮 🙏), not a setting (clients never read settings; the server accepts any valid emoji). Own emoji = any Unicode emoji via an **in-house curated picker — no new dependency** (prod builds with `pnpm --frozen-lockfile`). (c) **Events carry no per-viewer data**: EVT-089 has counts + `actor_id`/`actor_emoji`; `reactions`/`my_reaction` are added only by the opt-in viewer overlay in REST responses (`MessageSerializer::toArray($m, $overlay)`; `forEvent` and bot frames never pass it), because events are broadcast to everyone. `MessageStore.insert` MERGES, so edits/pages without reaction keys keep them, and a per-message in-flight guard stops stale REST pages/events from overwriting an optimistic tap. (d) **Canonical emoji**: server accepts exactly one grapheme cluster that is a WELL-FORMED emoji (flag, keycap, tag flag, or pictographs joined by ZWJ each with at most one of VS16 / skin tone — a bare `\X` is not enough: `👍`+a dangling ZWJ or +a combining mark is one cluster but a look-alike second chip; an edge ZWJ is already trimmed by `TrimStrings`) and stores `❤`→`❤️`, keycaps with VS16, so equal-looking emoji never become two chips; chat-core mirrors the canonical form (`canonicalReactionEmoji`) so toggling off works for picker values without VS16. (e) **DELETE returns 200 with state** (not 204) so clients reconcile from the response. (f) Deleted messages read `reactions:[]`. (g) Former members' reactions still count. (h) **Client freshness**: a reaction response stamps the message; a REST page whose request started at or before that stamp keeps the local summary (TC-CORE-REACT-003), and a counts refetch that raced a newer summary write is dropped, and it is skipped altogether when every event withheld during the request equals the response (our own echo) — otherwise every tap would fire the heavy reactors GET (TC-CORE-REACT-003). **Known gaps (v1)**: no push/in-app notification to the message author on reaction (Telegram does notify); no reactions in public-chat messages (separate tables); no Expo UI (types + event name only); no uploaded/custom emoji; **same user on two devices**: a change made on device B while device A has a reaction request in flight leaves A's `my_reaction` stale until its next refetch (events carry no per-viewer data); **event ordering**: each `message.reactions_changed` snapshot is read under the message-row lock, but broadcasts from different PHP processes are not guaranteed to arrive in lock order, so a late older snapshot can briefly show stale counts until the next event/refetch. | Customer request 2026-10-09 ("react with emoji on text / image / video like Telegram, 5 presets + own emoji"). Rejected: multiple reactions per user (UI + cap complexity; not requested); per-viewer `my_reaction` inside broadcast events (leaks/mis-attributes to other viewers); an emoji-picker npm package (lockfile + allowBuilds + audit gate); a new reactions table/migration (one already exists, deploy stays migration-free). | 2026-10-09 |
| DEC-099 | **Pasting images into the web composer (FR-MEDIA-001, TASK-WEB-010).** (a) Ctrl/Cmd+V with image files on the clipboard stages them exactly like picked files — same ticket → PUT → complete → send pipeline, same chip, same limits and blocked-type rules. (b) **Text wins:** if the clipboard also carries non-blank `text/plain` (a spreadsheet, a Word selection or a web selection also puts a rendered PNG on it) the browser pastes the text and nothing is attached; otherwise the image files are attached and the paste is intercepted. Measured in Chromium on macOS: a screenshot and a file copied in Finder arrive as one file item with no `text/plain`; browser "Copy image" arrives as `text/html` + the image. (c) The handler is React `onPaste` on the composer root, which hears only pastes that bubble up from its own textarea — nothing listens on `document`. (d) Browsers name every clipboard image `image.png`; those become `pasted-HHMMSS[-n].ext` (the user's local clock, `-2`/`-3` for same-second duplicates among the staged chips, extension from the MIME type); a real file name is kept. The part that differs comes first and the whole label stays within ~20 characters, because the chip clips names at ~22: the first version, `pasted-image-YYYYMMDD-HHMMSS`, put the seconds past the cut and two screenshots looked identical on a phone (UX review, 2026-10-09). ASCII on purpose — the label is also the attachment's `original_name` that recipients see and download, and a non-ASCII name's round trip through storage and `Content-Disposition` is unverified; the date is omitted because the message carries it. (e) Image files only: other pasted files and drag-and-drop stay unimplemented (TASK-WEB-010). The rule and the naming live in chat-core (`selectPastedImages`, `pastedImageName`); the web app only wires them. (f) **Deliberately deferred UX follow-ups** from the Codex review (`docs/reviews/2026-10-09/paste/README.md`) — each also affects attachments that do not come from paste, so they are separate changes: the staged chip shows a raw `[MEDIA_TOO_LARGE]` code with the Thai reason clipped, and a failed storage PUT reads the English `upload failed (413)`, both from the shared uploader and so shared with the paperclip; the chip row has no `aria-live` announcement (it must be a persistent region — a conditionally mounted one is not announced); the × remove button is a small touch target with an English accessible name; there is no visible hint that paste works or that text wins when the clipboard has both (Thai copy is a product decision); the composer's hint line is English. | Rejected: still attaching the image when text is present (a surprise upload on every spreadsheet paste, and the text the user wanted is lost); parsing `text/html` to guess intent (fragile — the plain-text test already separates every measured shape); a `document`-level paste listener (every mounted composer would inspect every paste in the app — the first implementation did this and was reviewed out); keeping the generic `image.png` (indistinguishable chips and messages); a Thai label such as `ภาพ 16-32-05.png` (suggested in review; the filename round trip is unverified — a copy decision to make deliberately); middle-ellipsis or two-line chips (change every attachment's chip, and the recipient still sees the long name); handling every file type (not requested; it widens the surface to the blocked-type and size rules without a design). | 2026-10-09 |
| DEC-100 | **Share a board ticket to chat, ticket links, link cards and external link previews (FR-KAN-007, FR-MSG-013).** (a) **Message shape = an ordinary text message containing the URL; the client upgrades it to a card** — no new `MessageType`, no `metadata` output, no change to `MessageWriter`/`MessageSerializer`/forward/edit/search/push/mobile (mobile must not crash on unknown kinds, and a structured kind touches ~10 surfaces). The row carries `{workspace slug, ticket ULID}` inside the URL and **no ticket content**. (b) **Grammar and origin rule** (FR-MSG-013): cards only for the app origin(s); `/support/*` and `/join/*` are bearer capabilities and are never carded or fetched; ONE card per message (supersedes the PO "ticket + meeting together"). (c) **New slim read endpoint API-240** instead of reusing `GET /board/tickets/{id}` (that ships 50 comments + 100 history rows, has no lane name/colour) and `GET /board` (it initialises = writes); live sync reuses `board.changed` (EVT-064, unchanged payload). (d) **External previews are IN** (customer decision) via API-241 + table `link_previews` (global, public-page metadata) + queue `previews` + `SafeUrlFetcher`: per-hop validation (http/https, no userinfo, ports 80/443), resolve **A and AAAA** and require EVERY address public (full IPv4/IPv6 deny list incl. metadata 169.254.169.254, `::ffff:` unwrapping, numeric-literal tricks), fail closed when unresolved, **DNS-rebinding defence by pinning the connection to the validated IP (`CURLOPT_RESOLVE`)**, manual redirects ≤ 3 re-validated per hop, no proxy/cookies/auth, 512 KB / 5 s per hop, `DOMDocument` with `LIBXML_NONET` (no entity/DTD loading), plain-text fields only, og:image re-encoded to WebP and stored on our media disk (never hotlinked, no SVG). Upstream failure is a uniform `none` so the endpoint is no internal-network oracle. (e) **Required deployment control — previews-worker egress**: run the `previews` queue worker as its OWN service with a firewall rule denying RFC1918, link-local (169.254/16), loopback and the docker bridge network; application checks are defence in depth, not the only line. (f) **Documented residual risk**: when any member's client renders a link, OUR server issues one GET to an arbitrary public URL, so a **one-time-use public link pasted into chat (password reset, magic link, single-use invite) can be consumed by the unfurl**. Mitigations: URLs with a token-looking path/query segment (≥ 32 chars of `[A-Za-z0-9_-]` or 64 hex) → `none`; app/ticket/meeting/`/support`/`/join` URLs refused server-side; kill switch `link_preview.enabled`; only ONE URL per message is previewed; per-user and per-workspace fetch budgets. Also accepted: the cache is global, so a member can learn that a given URL was previewed by someone else (public-page metadata only). (g) **Deep link**: `?ws=<slug>` selects the workspace (switch only when the viewer is a member, never "try all"); login `returnTo` is extended with a whitelist (`ticketReturnPath`) because today only `/meet/<hex>` survives login. (h) **FR-KAN-006 is already taken** (ticket images) — the share feature is FR-KAN-007. (i) **Known gaps (v1)**: mobile native has no cards; the meeting card cannot show "full"; board UI stays English except the new keys; push/search/room-list server text is the raw URL (the web room list relabels it). | Customer request 2026-10-10 (share a ticket into chat with a live card, ticket links, link previews incl. external sites, join card for public meeting links). Rejected: a structured `ticket_share` message kind / system message (wide blast radius, mobile risk); storing a ticket snapshot in the message (stale, leaks via search/push); reusing `OpenAiCompatibleProvider`'s host check (IPv4-only, fails open, no redirect handling); hotlinking third-party og:images (IP/tracking leak, mixed content); carding `/support` links (normalises pasting bearer links; open question to the customer, default no); multi-room share in one send. | 2026-10-10 |
| DEC-101 | **Avatar profile popup (FR-PROF-009).** (a) Web only, no new endpoint: data = `message.sender` + optional roster entry (presence, room role). (b) One popup owned by `ChatView`, implemented as a modal `<dialog>` (anchored card >760px, bottom sheet <=760px); outside click/Escape close it; switching by clicking another avatar is not supported. (c) Triggers: sender avatar and sender name in group rooms, never own messages or DM rooms; grouped follow-up rows are not focusable. (d) Only the AI bot (`AI_BOT_USERNAME = '__banana_ai_bot__'`, shared constant) is non-clickable; deactivated/suspended senders ARE clickable and a `404` shows "unavailable". (e) Room role chip only (owner/admin), no workspace-role badge. (f) The DM action navigates to the existing non-secret DM from the cached room list without a request, else `POST /rooms` (200 or 201 both navigate) and invalidates the rooms list; never a secret DM. (g) 24px avatar at <=760px (was hidden). (h) `createDm` semantics for suspended targets are not changed. |
| DEC-102 | **`rooms.dm_key` is unique per workspace (FR-ROOM-001).** The global `UNIQUE(dm_key)` made a second-workspace DM between the same pair impossible (insert collided, the workspace-scoped recovery lookup found nothing -> `404`). Index becomes `UNIQUE(workspace_id, dm_key)`; keys are not rehashed because every lookup is already workspace-scoped. A soft-deleted DM still pins its key (known, not fixed here). |
| DEC-103 | **Device ids are per user, and a push token lives on one device row (FR-NOTI-001).** Symptom: `Push could not be enabled: could not save this device (DEVICE_FORBIDDEN ...)`. Cause: the web client kept ONE device id per browser profile (`banana-chat:web-device-id`) while the server (API-070) binds a device row to the first account that registered it, so a second account signing in on the same browser presented the first account's id -> `403`, for ever. (a) **Web key is per user**: `banana-chat:web-device-id:<user_id>`; the old key is never read (its id may belong to someone else). **Not per workspace**: devices/focus are workspace-agnostic and one FCM token cannot sit on several rows. **Not per domain**: localStorage is already per origin and each deployment has its own database. (b) **Self-heal**: on `DEVICE_FORBIDDEN` the client mints a new id and retries once (`withDeviceIdRecovery`), so a browser already stuck needs no site-data clearing. (c) **Server**: ownership is checked BEFORE any write (the refusal used to null the owner's token first), and the token-drift clear now covers any other row holding the token, including the same user's earlier row — otherwise a re-minted id with the same FCM token hit `UNIQUE(user_id, push_token)` and returned `500`. (d) **Known gap**: mobile (`bc.device_id` in SecureStore) has the same one-id-per-device shape and is not changed here (needs an app build). | Reported 2026-10-12 on a browser used by two accounts. Rejected: re-parenting the row to the new caller (any holder of a leaked id could steal another user's device row); a per-workspace id (breaks the unique token rule). | 2026-10-12 |
| DEC-104 | **Password group rooms extend `public_chat_rooms` instead of a new bounded context (FR-PCHAT-040..042).** Changes specced 1:1 behaviour (DEC-060: one capability link = one conversation, no workspace identity): a `group` room is shared by many guests, each identified by display name after a room password. Chosen over a new table because transcript, realtime channels, uploads, staff queue and expiry already exist. Guards: `kind` column (default `support`), partner API still sees only support rooms, per-guest token (sha256) instead of per-link identity, per-guest rate bucket + x10 per-code ceiling, idempotency unique now includes `guest_id`. Re-entry by case-insensitive name is deliberate (no accounts) — anyone with the password can claim a name; accepted, the password is the trust boundary. Meetings reuse FR-MEET with a never-disclosed code. | 2026-11-02 |
| DEC-105 | **Group-room UX redesign is presentation-only (FR-PCHAT-043).** No endpoint, schema or realtime change. Pure helpers (password generator/length guidance, expiry parsing) live in `packages/chat-core`. `MediaPanel` gains an `embedded` presentation and `initialMedia` (mic/camera start state) rather than a second video component, so the join effect and FR-CALL-007 stay single-sourced. "Forget this device" is client-only: the guest token is dropped locally, the server session is untouched. Skipped by design: device pickers/local preview in pre-join, presence roster, "welcome back" distinction (would need a `reentered` API field). | 2026-11-02 |
| DEC-106 | **Composer Enter behaviour is a per-browser choice (FR-COMP-001).** Default stays Enter sends, Shift+Enter newline. A keyboard toggle next to Send switches to Enter newline, Ctrl/Cmd+Enter sends. Stored in localStorage (`bc.composer.enterSends`), not on the account, so it does not follow the user to other devices; the user chose this. Scoped to the main workspace composer only (public chat pages keep their own handling). IME composition never sends. | 2026-11-04 |
| DEC-107 | **Room export is a per-ROOM bearer token verified by sha256 equality — not an APP_KEY ciphertext, not a guard, not a user (FR-REXT).** The customer's summarizer integration must read ONE room on a schedule: no session, no workspace header, no membership — so the token's `room_id` IS the scope and `VerifyRoomExportToken` (alias `export.token`) establishes the workspace from the token row itself, the same not-a-guard contract as the partner HMAC tier (`Auth::viaRequest` needs an `Authenticatable`; a server is not a person; every failure is a `REXT_*` `ApiException`, never an `AuthenticationException` that bootstrap would mislabel `AUTH_TOKEN_INVALID`). **(a) Hash, not DEC-062's encryption**: the HMAC secret must be recomputed into `hash_hmac()` per request, so it lives as key material encrypted under APP_KEY; the export token is verified by EQUALITY — `sha256(presented)` IS the lookup key — so a digest at rest is strictly better (DB dump without APP_KEY yields nothing usable; no decrypt step or APP_KEY-rotation failure mode exists on this path). Same family as access tokens (DEC-006). Plaintext (`rex_`+64 hex, scanner-pattern-matchable) exists exactly once: the API-249 response / Filament one-time notification; `token_last4` is display-only. **(b) One code for invalid** — unknown, revoked and workspace-gone share `REXT_TOKEN_INVALID` (no enumeration oracle); `REXT_TOKEN_EXPIRED` is separate because the holder always knows their own expiry. **(c) Revocation is a row UPDATE** (FR-PCHAT-032 precedent) so the audit trail and room provenance survive. **(d) Revocation is BY ROOM+id** — room A's admin cannot revoke room B's token through A's path. **(e) Read sweeps are audited per request** (`room_export.messages_read`, `ActorType::System`, target = token, actor NULL) and that row is the usage source of truth — no `use_count` column to drift; failed reads audit nothing so a prober cannot inflate the trail. **(f) Archived workspace still reads** — the tier is read-only end to end (the HMAC tier demands Active because partners WRITE; `WorkspaceContextMiddleware`'s own archived=read-only semantics apply here). **(g)** DMs: both parties are `RoomRole::Member` so issuance is a ws-admin act. **(h)** Limiters are NAMED and keyed on `sha1(bearer)` (raw credential never in a cache key) / per-user for issuance. **Rejected**: a guard + `Auth::viaRequest` (mislabels every failure); Crypt-encrypted secret (nothing needs the plaintext back); a workspace-level export token (blast radius = every room; per-room binding makes a leaked token one room); `use_count` column (a second copy of a fact the audit already has); numeric throttles (repo rule — named only). | 2026-12-14 |
| DEC-108 | **1-1 AI history contains only answered turns (FR-AI-005).** A `user` turn enters the prompt only if an assistant child answers it (`parent_message_id`, FR-AI-009 — `completed`/`cancelled` with content) or one is `pending`/`streaming` for it; the newest included row is exempt because the current generation is answering it; assistant turns with no content (cancel before the first token) are dropped — a backend that discards empty turns would recreate adjacent `user` turns anyway. **Why**: the status filter alone left `failed` answers' questions dangling in the prompt, and consecutive unanswered `user` turns are the measured cause of the model re-answering stale questions — DEC-084's group-room report; the 1-1 path was left unchanged back then on "0 failed replies observed on staging/prod", an empirical assumption, not a structure. **Rejected**: prompt prose ("answer only the latest") — loses to structure per DEC-084's measured result; a message-count cap — the token budget already bounds size, and alternation is the property that matters. | 2026-12-20 |
| DEC-109 | **A scheduler reaper converges lost AI generations to `failed` (FR-AI-003).** `GenerateAiReply` has `$tries=2`; a process-level kill (660s timeout / OOM) skips `fail()`, leaving `pending`/`streaming` rows that make the conversation answer `409 AI_GENERATION_IN_PROGRESS` forever. `ReapStuckAiGenerations` (every 5 min, `onOneServer`, default queue — not `ai`, which may be the thing that is broken) finalizes rows older than 30 min with `fail()`'s exact effects: `status=failed` + `AI_PROVIDER_ERROR`, `ai.message.failed` broadcast, `ai:cancel:*` cleanup, usage `failed` bump. 30 min clears the worst legitimate lifetime: 2×660s timeout + up to 730s `retry_after` gap ≈ 23 min. **Rejected**: shorter thresholds (race a live attempt 2 that only refreshes `updated_at` when it starts); auto-retrying the generation from the reaper (the user's "ลองใหม่" owns retries; a retry without a live user can loop spend). | 2026-12-20 |
| DEC-110 | **AI message translation is a viewer-private lens over the existing AI stack (FR-TR, API-260).** The endpoint reuses AiGate/consent/allowlist, the FR-AI-010 daily quota, the circuit breaker, the `ai-send` limiter and `OpenAiCompatibleProvider` (non-streaming `chatWithUsage()`, `temperature 0.1`, usage → `ai_usage_daily`); the provider sees system + body only. `source_version` = `messages.edit_count` (already incremented by the editor). The only persistence is the viewer's localStorage (`banana:translation:v1:{userId}:{workspaceId}:{roomId}:{messageId}`), cleared on every logout path by hooking `TokenManager.clear()`'s `setRefreshToken(null)` (the single call all logout shapes make); the server keeps only a 60s memo behind a lock to dedupe concurrent identical requests. **Rejected**: storing translations server-side per viewer (N rows per message, retention/PDPA surface, and the brief forbids shared visibility); calling the provider from the browser (keys would ship to the client); broadcasting translations to the room (privacy + noise); a server TTL cache as source of truth (the client cache plus dedup memo covers correctness; a warm server cache is a P2 optimization only). Deviations recorded from the approved brief: `file` messages are treated as non-translatable (the brief's scope table does not list file captions), and deleted messages answer 422 `TR_NOT_TRANSLATABLE` instead of 404, mirroring the `MSG_NOT_EDITABLE` convention of resolving deleted rows. Brief: `docs/briefs/ai-message-translation.md`. | 2026-12-20 |
| DEC-111 | **Drag & drop attachments reuse the entire upload pipeline and keep sending manual (FR-WEB-DND).** Drop, picker and paste feed ONE `addFiles()` inside `useUploader`, which stays the single upload-state owner; the transport is the existing API-060 ticket → PUT/multipart → complete → outbox path with a client-side 3-slot queue (chat-core `createUploadQueue`) that preserves selection order for display AND send, real byte progress via the XHR twin (`putWithProgress`), per-file abort/retry, and a 60s-window-free client cache of nothing — staged state dies with the composer's per-room key. The drag engine gates on `dataTransfer.types` containing `Files`, counts depth to stop overlay flicker, classifies folders via `webkitGetAsEntry` (zero-byte/no-mime fallback where entries are unavailable), and a window-level guard turns an outside drop into a no-op instead of a navigation. **Rejected**: auto-sending after the last upload completes (silent sends destroy trust; the user composes a caption), accepting drops on the sidebar (a wrong-room attach is the worst failure mode this feature can have), auto-expanding dropped folders (a folder can be 10k files — one misclick nukes the composer), a second upload-state store beside `useUploader` (two sources of truth would drift on progress and abort), and blocking confirm dialogs for folder/mixed drops (the app has none; an inline summary block is the same information without hijacking the thread). The send-guard fix in the same increment closes a real bug: `canSend = text \|\| sendable` let a message leave with an in-flight attachment that the send-time filter then silently dropped — partial attachment loss; the new single condition gates button, Enter and `send()` alike and never auto-sends later. **Fix round (same day, review findings):** ALL four `useUploader` consumers (composer, board, notes, public chat staff + visitor) now gate on the shared `sendable` flag — the public-chat pages' hand-rolled busy check ignored `queued` and silently dropped queued files at send, and blocked-extension files had stopped surfacing outside the composer; rejections now render on every surface through its own locale mechanism. The overlay watchdog that clears a stranded drag session runs at 400ms, NOT the suggested ~150ms — Chromium fires `dragover` every ~350ms for a stationary pointer, so 150ms would close real stationary drags. The three minor findings were fixed, not accepted: removing a card closes a `MediaViewer` previewing it before the blob URL revokes, `cancelQueued` only tracks ids actually queued (running ids leaked in the set), and duplicate badges dropped their per-card `role="status"` in favour of the one aggregate `aria-live` region. **Review round 2:** the watchdog was raised again, 400ms → 1000ms — a stationary pointer fires `dragover` every ~350ms ±200ms (spec), so even 400ms could reset mid-hover, and the reset used to strand the drop because `onDragOver` never re-armed a reset session; `onDragOver` now re-arms (`dragRoom ??= roomId`, count, watchdog) while the `[roomId]` effect still makes a room-changed drop attach nothing. Safari's null `relatedTarget` on every intra-surface crossing flickered the overlay, so null-target resets are deferred ~50ms and cancelled by the crossing dragenter/dragover. Public chat staged chips map error keys and statuses through `en()`/`tr()` and say to remove the file, and NotesPanel clears its rejection list on save/remove/new pick. | 2026-12-20 |
| DEC-112 | **Permanent meeting links are a nullable `expires_at`, not a flag or a sentinel (FR-MEET-001).** `meetings.expires_at` becomes nullable; NULL means "never expires". A boolean column or a far-future sentinel would duplicate the fact the timestamp already carries and let the two disagree; one column, one predicate — `MeetingService::available()` is the single source of truth (`! $m->expires_at \|\| $m->expires_at->isFuture()`), and `ReconcileMeetings` needs no change because it only reacts to timestamps it can compare. Creation distinguishes explicit null from an absent key via `array_key_exists` (null → permanent; absent → the 168h default) so a plain `?? 168` cannot conflate "make it permanent" with "use the default". The owner can change expiry after creation through `PUT /api/v1/meetings/{id}/expiry` (convert to permanent, shorten, or revive an unended meeting; 409 once ended) — reviving matters because expiry is data, not a lifecycle event: a past timestamp is just a value. The migration uses raw `ALTER TABLE ... DROP NOT NULL` / `SET NOT NULL` DDL following the 2026_09_16_000004 precedent (catalog-only on PG, documented there as the reason `->change()` is avoided for nullability changes); `down()` deliberately fails loudly rather than destroying permanent rows by re-inserting a fabricated expiry. The expiry endpoint is DB-only like `end()` — no `calls.enabled` guard — and scoped by workspace + `created_by` (404 for everyone else). **Rejected**: a `permanent` boolean (two sources of truth), a 100-year sentinel (lies in the DB, breaks "is it expired" comparisons at the edges), and client-side-only null handling (the API must own the shape so lobby cards and reconciliation agree). | 2026-12-21 |
| DEC-113 | **The app icon badge is a client-only mirror of the tab title count (FR-NOTI-007).** `navigator.setAppBadge` is driven by the same API-008 `total_unread` sum, so no API, schema or push payload change. Cleared under privacy mode (FR-NOTI-009) and on logout. Badging while the app is closed would need service-worker and push payload changes and is deferred. | 2026-12-26 |

---

## 16. Changelog

2026-12-26 — FR-NOTI-007 / DEC-113: unread count on the installed web app icon (Badging API), web client only.

2026-12-21 — FR-MEET-001 / DEC-112: permanent (no-expiry) public meeting links — `meetings.expires_at` nullable (null = never expires); creation accepts `expires_in_hours: null`; owner-editable expiry via `PUT /api/v1/meetings/{id}/expiry` (convert to permanent, shorten, revive; 409 when ended). `MeetingService::available()` remains the single availability predicate; `ReconcileMeetings` unchanged. Shared types `PublicMeeting`/`MeetingLobby` `expires_at: string | null`; api-client `updateMeetingExpiry`. Web: create-form "Never expires" option, null-safe card status, per-card expiry select; `chat.meetingCardNever` string (th+en). Tests TC-MEET-013..016 (pest) + Playwright meeting-expiry spec.

2026-12-20 — FR-WEB-DND / DEC-111: drag & drop file upload on web — drop-zone overlay over the conversation pane (depth-counted drag engine, Files-only gate, window navigation guard, folder rejection), attachment tray shared by drop + picker + paste (image/video/document cards, real byte progress, per-file retry/cancel, 3-concurrent queue in selection order, duplicate warning, mixed-drop summary), and the send-guard fix (text + in-flight upload no longer sends partial attachments). Reuses API-060 ticket → PUT → complete → outbox; no new API or tables. Strings via `chat.dnd.*`/`chat.attach.*` (th+en). Tests TC-WEB-DND-001..070 (26 Playwright + chat-core vitest; regression-first for the send guard). Brief: `docs/briefs/drag-drop-upload.md`.

2026-12-20 — FR-TR / DEC-110: AI message translation — viewer-private per-message translation through the AI provider stack (`POST /api/v1/rooms/{roomId}/messages/{messageId}/translate`, API-260; translation-only prompt, temperature 0.1, gate/quota/breaker/`ai-send` reuse, `TR_*` error codes, concurrent-request dedup). Web: in-bubble Translate menu item + section, language picker (th/en pinned, search, popover/bottom sheet), skeleton/error/copy, 200ms animation, light/dark; localStorage cache `banana:translation:v1:{user}:{ws}:{room}:{message}` with edit/delete invalidation and logout clearing on all paths. Tests TC-TR-001..025 (19 pest + 11 vitest + 17 Playwright). Brief: `docs/briefs/ai-message-translation.md`.

2026-12-14 — FR-REXT / DEC-107: room export — read-only message API per room. `room_export_tokens` (sha256 at rest, `rex_`+64hex bearer), `VerifyRoomExportToken` machine tier (`GET /api/v1/export/rooms/{room}/messages`, API-247), member-tier management API-248..250, per-request `room_export.messages_read` audit, Filament `room-export-tokens` resource (issue/revoke/rotate, one-time notification), named limiters `export-read`/`export-issue`. Tests TC-REXT-001..055. No web/mobile UI (phase 2).

2026-11-04 — FR-COMP-001 / DEC-106: composer Enter-to-send toggle (per browser, localStorage). Default unchanged. Ctrl/Cmd+Enter sends in newline mode. Tests TC-UI-COMP-001..003.

2026-09-19 — DEC-078 bubble refinement following user photo: short plain-text metadata inline, compact44px-minimum reply inset; synthetic Thai bubble geometry regressions. Full19 browser tests passed locally.

2026-09-19 — DEC-078 visual refinement: compact filter pills, softer chat surfaces, selected-row edge indicator, rounded composer/circular send, frameless mobile Back, self-hosted Noto Sans Thai (OFL) and app-locale message times. Full17-case browser suite passed; customer visual acceptance remains open.

2026-09-19 — DEC-078 / PLAN_ASTRA follow-up: web chat layout and contextual actions redesigned; cached room navigation survives refresh failure; quote highlight lifecycle, scoped history pagination and viewport anchors corrected. Added isolated Playwright UI regression suite. See `UI_REVIEW_ASTRA.md` for validation and remaining acceptance gates.

2026-09-11 - TASK-WEB-018: shared system-wide button dimensions (40px desktop, 44px touch, compact formatting toolbar), uniform SVG message actions, responsive chat action rows and AI controls. Size and visual regression evidence: docs/reviews/2026-09-11/buttons/.

2026-09-11 - TASK-WEB-018, FR-MSG-005/006, FR-SRCH-001/002: fix disappearing message actions with an explicit persistent menu, keyboard access and direct touch controls; constrain mobile search filters; resolve sent processing attachments to ready/failed without reloading (FR-MEDIA-004). Playwright regressions: TC-WEB-UI-keyboard-message-actions, TC-MSG-UI-persistent-actions, TC-WEB-UI-tablet-touch-actions, TC-WEB-UI-search-mobile. Production deployment and verification are required for this change.

| Version | Date | By | Change |
|---|---|---|---|
| 1.15.21 | 2026-09-23 | Claude | **Unconfigured AI now explains itself instead of inviting a chat that cannot send, and status can finally tell “no provider” from “workspace not allowed” (FR-AI-001, TC-AI-125, TC-UI-014; no DEC — implements an existing AC)**: FR-AI-001 AC#2 (§ line 1343) has always said that with no `is_enabled && is_default` provider the nav entry stays visible and opening it shows “ผู้ดูแลยังไม่ได้ตั้งค่า AI”. It was never implemented: `configured` was returned by API-100 and typed in `packages/shared`, but **no client code read it**. So an unconfigured instance rendered the ordinary sidebar empty state (`ai.empty` / `ai.emptyHint` — “no conversations yet / start a new chat”, an invitation to four actions that all 503), a working-looking “new chat” button whose blanket catch popped the consent dialog, and on `/ai/:id` a fully enabled composer; the user learned the truth only from a failed send, because `loadConversations` swallows the 503 in a bare `catch {}`. **Backend prerequisite, found by Codex and proven before fixing**: `AiController::status` derived both flags from `AiGate`'s provider, which is null for *either* reason, so a workspace-denied user reported `configured:false` + `allowed_in_workspace:true` — byte-identical to no-provider-at-all, and both flags wrong. A throwaway Pest run confirmed all three cases before any change. `status` now resolves `AiProvider::defaultProvider()` independently (the same `is_enabled && is_default` query the gate uses, so nothing else moves), computes `allowed` separately, and withholds the provider name/model from a workspace that may not use it. Side effect: `AiAssistantView`'s `ai.notAllowed` branch becomes reachable for the first time. **UI**: new shared `AiNotConfigured` component rendered in both the pane (before the memories/chat/deep-link branches, inside the pane so the header keeps its mobile back button) and the sidebar (ahead of search, cached rows and `ai.empty` — cached conversations can outlive a removed provider). Both surfaces carry it because the mobile shell shows exactly one at a time. New chat, memories and search are not rendered at all rather than disabled or `hidden`: nothing re-enables them until an admin acts, and the guard is `aiReady` (status known AND configured AND allowed) rather than `notConfigured`. `is_system_admin` is now typed on `Me` (`UserResource` always sent it; nothing could branch on it), so an admin gets an actionable hint plus a link to `/admin` while a member is told to ask one. Four new keys in both locales (en/th verified at identical 273-key sets). Requests are gated on positively-confirmed readiness (`configured === true`, not `!== false`) because `open()` → `loadMessages` awaits without a catch while its caller discards the promise, so a doomed call surfaces as an unhandled rejection. Codex's proposed loading/ready state machine was deliberately **declined** as a redesign of the store's loading model that AC#2 does not require. **Caught by looking, not by asserting**: the admin CTA was first styled `.bc-chat-control` — a 40px icon button — and screenshotted as one word per line overlapping the hint, with every test still green; it is now `.bc-primary` (explicitly supported as `a.bc-primary`, buttons.css:13) with a scoped rule. Codex round 2 returned FIX on three points, all taken: `startNewChat` was unguarded, so on a cold load — where `status` is still `null` and therefore *not* `notConfigured` — the button rendered and its 503 landed in a blanket catch as a **consent dialog**; `hidden={notConfigured}` leaned on Tailwind preflight's `[hidden]{display:none!important}` to beat these elements' own `display:flex` (verified present, but load-bearing and undeclared); and it missed the workspace-denied case entirely, which reports `configured:true` and so kept every failing control on screen. Render-gating on `aiReady` fixes all three at once. Codex round 3 then found that applying those fixes had introduced a regression into the **healthy** path, independently caught by review: gating `loadConversations` on readiness left `loading` false while `/ai/status` was in flight, so the nav body hit `!loading && conversations.length === 0` and rendered `ai.empty` — “no conversations yet / start a new chat” — for one RTT on every normal cold load, to a returning user with a full cached list no less (the cache hydration lives inside `loadConversations`). Instant mocks cannot see this, so the new test holds `/ai/status` open 900ms and checks `ai.empty`'s count **point-in-time** rather than with the auto-retrying matcher, which would simply have waited out the delay and passed regardless. The skeleton now covers unknown status, `ai.empty` requires readiness, a denied workspace gets `ai.notAllowed` instead of falling through to the same invitation, and the search branch is readiness-gated because a stale `debounced` term survives a workspace switch after its input unmounts. A further one-render-frame transient remains impossible to observe from a test — readiness flips during render while `loadConversations` cannot set `loading` until the effect runs after commit — so an `everLoaded` flag closes it as a defensive guard. It is one of the two guards here that are *not* mutation-tested — its window is sub-frame, and the readiness gate on the search branch would need a workspace switch performed mid-search to observe; both are recorded as defensive rather than proven. Verified: TC-AI-125 asserts all three status cases and is mutation-tested (reverting the controller reddens it on the `configured` assertion); TC-UI-014's six cases cover 390px/1440px across both `/ai` and `/ai/:id`, admin vs member, workspace-denied, slow-status, and a configured-instance control, and are mutation-tested twice — forcing `notConfigured=false` reddens the three unconfigured cases while the control stays green, and reverting the control guard from `aiReady` to `notConfigured` reddens *only* the denied case, which is precisely the gap it was added for. Its first 390px assertion used `.first()` and failed correctly, having asserted DOM order and picked the hidden sidebar copy on a deep link. `apps/api/tests/Feature/Ai` 78 passed/1 skipped, e2e UI 29/29, web typecheck and lint clean, production Vite build green. Four mutation tests in all: reverting the controller reddens TC-AI-125; forcing `notConfigured=false` reddens the three unconfigured UI cases while the configured control stays green; reverting the control guard to `notConfigured` reddens *only* the denied case; and reverting the skeleton/empty conditions reddens *only* the slow-status case. **Found but NOT fixed**: FR-AI-001 AC#1 says the nav entry should be hidden when `ai.enabled=false` or the workspace is not allowed — `AppShell.tsx:132` never gates it and does not read AI status at all (separate change, own tests). **Caught only by the post-deploy check on prod**: TC-UI-014's `getByLabel('แชทใหม่')` matched nothing — `ai.newChat` is “บทสนทนาใหม่” — so every `toHaveCount(0)` against the new-chat button passed vacuously, and the hiding was really only proven by the neighbouring search-placeholder assertion. The prod browser check reported the button invisible on a healthy instance, which is what exposed it. All five Thai literals in these tests now reference `packages/shared/i18n/th.json` directly, where a wrong key is a compile error rather than a silently green test, and the configured-instance case asserts the controls are **visible** so that a locator matching nothing can never again satisfy the negative assertions. TC-UI-007 (typing subscription over the mocked websocket) flakes at roughly 1 in 10 — `expect “มินตรา Chen”, received “”` — and touches none of this code. Proven pre-existing rather than assumed: reverting both e2e files to clean `main` reproduced the identical failure at 1 in 10 before restoring. |
| 1.16.7 | 2026-09-30 | Claude | **Profile photos in calls and public meetings (FR-PROF-007, DEC-089, TC-CALL-043..045, TC-MEET-012, TC-CORE-AVATAR-010..012, TC-WEB-CALLAVATAR-001..010)**: API — LiveKit join tokens carry `metadata` `{"avatar": {...}\|null}` (guests null) with URLs signed past the token expiry; call object gains `caller_avatar` / `peer_avatar` (DM). Shared types: optional `caller_avatar` / `peer_avatar` on `RoomCall`. chat-core: `parseParticipantAvatar`. Web: new `CallTileBody` (LiveKit's default tile body with a camera-off photo placeholder) in grid, focus stage and thumbnails — centred circular `Avatar` sized in tile container units, name underneath, speaking ring on the photo, GIF honours reduced motion, initials for guests/errors, live cameras unchanged; incoming banner shows the caller photo with a call-kind badge (two-row layout on phones); DM call header shows the peer photo. FR-CALL-007 focus logic and FR-CALL-009 rejoin untouched (header photo is not a join dependency). Playwright harness `e2e/ui/harness/call-tiles.html` renders the real `Tiles` on an unconnected LiveKit `Room` with synthetic participants. |
| 1.16.8 | 2026-10-01 | Claude | **Group photo (FR-PROF-008, DEC-090, API-022, TC-ROOM-083..094, TC-WEB-ROOMAVATAR-001..010)**: a group room's owner/admin sets, replaces or removes the group picture (still image or GIF) from the room tools menu / header; everyone in the room sees it in the room list and chat header. API — `PATCH /rooms/{id} {avatar_attachment_id}` now requires room owner/admin (members → 403 `ROOM_FORBIDDEN` regardless of `who_can_edit_info`) and the same own+`kind=avatar`+`ready` check as `PATCH /me` (else 422 `AVATAR_INVALID`; closes the any-ULID hole); every room payload carries `avatar {sm, md, animated}`; system message `room_avatar_changed`; EVT-002 stays URL-free. Web: `AvatarEditor` gains a room target. |
| 1.16.9 | 2026-10-02 | Claude | **"Call started" message with Join (FR-CALL-010, DEC-091, TC-CALL-046..048, TC-WEB-CALLMSG-001..007)**: starting a NEW room call (DM voice/video, group video) writes system message `call_started` `{call_id, kind}`; the web timeline renders it as a card (caller, kind, time, live participant count) with a Join button while the call runs, "You're in this call" for the joined tab, "Call ended" afterwards — state read from the live calls list. System messages are now fanned out live (EVT-010 `message.created` + `room.activity`) after commit; one shared preview text for list and realtime. Public meetings have no room, so no message. |
| 1.16.10 | 2026-10-04 | Claude | **Everyone can rename the group and change its photo (FR-ROOM-007, FR-PROF-008, DEC-092, API-022, TC-ROOM-085/095/096, TC-WEB-ROOMAVATAR-001, TC-WEB-ROOMRENAME-001..007)**: DEC-090's owner/admin-only photo gate is removed — name, description and photo all follow `who_can_edit_info` (default `everyone`; `admins` remains the opt-in lock). Web: new "Rename group" dialog in the room menu; photo controls shown to every member unless the room is admins-only. `Room.settings` typed on the client. |
| 1.16.11 | 2026-10-05 | Claude | **Workspace name and photo (FR-WS-004, DEC-093, API-013, EVT-088, error `WS_FORBIDDEN`, TC-WS-013/025..031, TC-WEB-WSINFO-001..009)**: owner/admin (or system admin) renames the workspace and sets/replaces/removes its photo; `PATCH /workspace` implemented, `avatar` added to every workspace payload, URL-free `workspace.updated` + audit `workspace.updated` on real change only. Web: account-menu items, sidebar tile shows the photo, `session.applyWorkspaces` keeps the current workspace fresh. Expo: type only. |
| 1.16.12 | 2026-10-06 | Claude | **Phone call volume restored (FR-CALL-008/009, DEC-094, TC-CALL-049..050)**: DEC-086(c) had removed the Web Audio boost on phones (100% cap, quiet calls since 2026-09-30). The AudioContext is now created everywhere; `useCallPlaybackFallback` un-mutes the `<audio>` elements only while the context is not running and re-mutes them when it runs. `isMobileBrowser` deleted. Vitest (chat-core 262) + Playwright `call-audio.spec.ts` (4 tests, mutation-checked). |
| 1.16.13 | 2026-10-06 | Claude | **Closed-app ringing push for 1-to-1 calls (FR-NOTI-010, DEC-095, TC-NOTI-054..063)**: DM calls now push to the callee's devices every 10 s during the 60 s ring (same-tag `renotify`, `requireInteraction`, TTL 60, high urgency), replaced by a quiet missed-call push when unanswered; respects DND/mute/sound and privacy mode; tap opens the room where the Accept/Decline banner already is. No schema/endpoint change. Limits: no looping ringtone, no action buttons, no group/native ring. DEC-RING-001's "background/terminated-app call push unimplemented" is now web-implemented, native still open. |
| 1.16.14 | 2026-10-06 | Claude | **Add members to a group, with search (FR-ROOM-004, DEC-096, TC-ROOM-097..100, TC-WEB-ADDMEM-001..007)**: ⋯ menu → "เพิ่มสมาชิก" opens a searchable multi-select of workspace members; people already in the group show "อยู่ในกลุ่มแล้ว". `GET /members` gains optional `room_id` → `in_room` (API-011). No schema change. |
| 1.16.15 | 2026-10-06 | Claude | **Add-members dialog polish on phones (DEC-096, TC-WEB-ADDMEM-007)**: footer count + clear link get their own row above two full-width 44px buttons; list grows with the sheet; search font 16px (no iOS zoom); no auto-focus of search on phones (keyboard stays closed until tapped); subtitle hidden on short/keyboard viewports; already-in-group rows dimmed more. No API change. |
| 1.16.16 | 2026-10-06 | Claude | **Add-members dialog is centered on phones (DEC-096, TC-WEB-ADDMEM-007)**: no longer a bottom sheet; centered with 12px side margin and a fixed list height so it does not jump while searching. TC-007 asserts equal top/bottom and left/right gaps. |
| 1.17.0 | 2026-10-07 | Claude | **"Member added" line names the people (FR-ROOM-004, DEC-097, TC-ROOM-101, TC-WEB-ADDMEM-008)**: `{actor} added {name, name, ...}`; `system_event.members` snapshot on add and group creation. No schema change. |
| 1.18.0 | 2026-10-09 | Claude | **Message reactions (FR-MSG-012, DEC-098, API-237..239, EVT-089, errors `REACTION_INVALID`/`REACTION_LIMIT`, TC-MSG-072..083, TC-CORE-REACT-001..005, TC-WEB-REACT-001..)**: one emoji per user per message (replace/toggle), 5 client presets + any Unicode emoji via an in-house picker; counts + `my_reaction` only in viewer-scoped REST responses (history, send, edit, pins), `message.reactions_changed` carries no per-viewer data; canonical emoji validation, 20-distinct cap under a row lock, throttle `message-react`. chat-core: `toggleReaction`/`reactToMessage`/`applyReactionsChanged` + in-flight guard; web chips/quick bar/picker/who-reacted. Existing `message_reactions` table reused — no migration. Hover trigger reveals on row hover (no dead zone), hidden ≤ 600 px; picker accepts pasted emoji + Thai keywords; stale-response guard (`mergePage`/`add`/`fillDelivered(messages, fetchedAt)`; page, send and edit responses all pass their request start time); structural emoji validation (no dangling-ZWJ / combining-mark / stray-tag look-alike clusters), client `canonicalReactionEmoji` (picker `☕` toggles off the stored `☕️`), and no extra reactors GET after a tap whose only withheld event is our own echo. Known gaps: no author notification, no public-chat, Expo types only, same-user multi-device staleness, cross-process broadcast order (see DEC-098 h). |
| 1.18.1 | 2026-10-09 | Claude | **Paste images into the composer (FR-MEDIA-001, DEC-099, TC-CORE-PASTE-001..020, TC-WEB-PASTE-001..013)**: Ctrl/Cmd+V attaches clipboard images through the existing upload pipeline; real text on the clipboard wins so spreadsheet / Word pastes stay text; clipboard images get a short unique `pasted-HHMMSS` label (whole in a phone chip) while real file names are kept; the chip shows the full name on hover (`title`); scoped `onPaste` on the composer root, no `document` listener. Review, screenshots and measurements: `docs/reviews/2026-10-09/paste/README.md`. The UI fixture gained an opt-in `uploads` mock (ticket → PUT → complete) and records the message POST. No API, schema, event or setting change. |
| 1.19.0 | 2026-10-10 | Claude | **Share ticket to chat, ticket links, link cards, external link previews (FR-KAN-007, FR-MSG-013, DEC-100, API-240..241, error `LINK_PREVIEW_INVALID`, settings `link_preview.enabled`/`link_preview.blocked_hosts`, limiters `board-card`/`link-preview`, TC-KAN-016..020, TC-MSG-084..098, TC-MEET-CARD-001, TC-CORE-069..075, TC-API-CLIENT-CARD-001, TC-WEB-TSHARE-001..008, TC-WEB-LINK-001..012)**: a share/pasted ticket, meeting or external URL is an ordinary text message the client upgrades to ONE card (chat-core `classifyLink`/`extractLinkCards`); ticket card from the slim API-240 and live via `board.changed`; meeting card from the existing lobby with Join in a new tab; external preview via a queued SSRF-guarded fetcher (DEC-100: per-hop checks, IP pinning, image re-encode, previews-worker egress requirement, residual one-time-link risk); `/support` and `/join` never carded. Deep link `?ws=` + login return whitelist. Slice S0 (foundation: types, i18n, api-client, chat-core, routes/limiters/settings, spec) landed first; controllers are 501 stubs until S1/S2. FR-MSG-010 "Link preview" and Appendix C updated. |
| 1.20.0 | 2026-11-02 | Claude | **Password-protected public group rooms with guest re-entry and room video meeting (FR-PCHAT-040..042, DEC-104, API-217..219, API-242..246, TC-PCHAT-060..067)**: members create a group room (+optional meeting) in-app, guests join with room password + display name and re-enter as the same guest; password rotation revokes guests. Migrations `2026_11_02_000001/2`. Web + API + shared/api-client. Deploy: api + worker + web images; run migrations. |
| 1.21.0 | 2026-11-02 | Claude | **Group-room UX redesign (FR-PCHAT-043, DEC-105)**: creation modal + success card, room-tools drawer, guest gate/chat redesign with EN/TH switch and "Forget this device", video pre-join + embedded split layout. Web + shared i18n + chat-core only; no API or migration. Deploy: web image. |
| 1.22.2 | 2026-12-20 | Claude | **AI 1-1 history carries only answered turns (FR-AI-005, DEC-108, TC-AI-126/127)**: `ContextBuilder` includes a past `user` turn only when an assistant child answers it (`parent_message_id` → `completed`/`cancelled` with content) or is `pending`/`streaming` for it; the newest included row (the one being answered) is exempt; empty assistant turns (cancel before the first token) are dropped. Fixes the assistant re-answering stale questions after a failed generation — the 1-1 shape of the DEC-084 group-room bug. Test fixtures set `parent_message_id` to match what the send flow actually writes; snapshot `reply-request.json` gains the paired user turn. Ai suite 92 passed / 1 skipped (fixture-gated, pre-existing). |
| 1.22.3 | 2026-12-20 | Claude | **Reaper for wedged AI generations (FR-AI-003, DEC-109, TC-AI-128..130)**: new scheduled job `ReapStuckAiGenerations` (every 5 min, `onOneServer`) finalizes `pending`/`streaming` rows older than 30 min (`status=failed`, `AI_PROVIDER_ERROR`, `ai.message.failed` broadcast, `ai:cancel:*` cleanup, usage `failed` bump). A worker killed between attempts never runs `fail()`, so the conversation answered `409 AI_GENERATION_IN_PROGRESS` forever. 30 min clears the worst legitimate lifetime (retry_after 730s covering attempt 1's 660s, then 660s for attempt 2 ≈ 23 min); a threshold−1 row survives two runs in tests. `GenerateAiReply::handle()` also skips `failed` rows now, so a job that sat queued past the reaper cannot resurrect the row it finds (TC-AI-130). |
| 1.22.1 | 2026-12-14 | Claude | **Room Export integration docs + admin guide page (FR-ADM-017, documentation only, no DEC)**: the FR-REXT feature ships with its own integration documentation, mirroring the FR-ADM-016 pattern exactly. New `apps/api/resources/docs/room-export/` tree (under `resources/` so it ships inside the api image — prod build context is `apps/api`): a code-verified guide README (verified against `RoomExportController`/`RoomExportTokenController`/`MessageSerializer`/`VerifyRoomExportToken`, not the aspirational spec — quickstart with issue→read→catch-up→backfill loops, the two-tier map, fail-closed verification order and the no-oracle code sharing, all four endpoints with real request/response shapes, cursor rules incl. "after_seq wins"/always-ascending/tombstone-contiguous-seq, the full message object with tombstone + attachment-temporary-URL semantics and the deliberate `reactions`/`my_reaction` absence, error table, named limiters, the audit trail as usage source of truth, security notes, troubleshooting) + a runnable Bruno collection (`01 Export` machine tier, `02 Manage` member tier; no signer needed — plain bearer; every request carries contract assertions in its `tests` block). New Filament page `/admin/room-export-integration` ("Export guide", System group, `heroicon-o-archive-box-arrow-down`) — curated summary (who-reads-export cards, before-you-start, first sweep, worked API-247 example on `config('app.url')` host, cursors table, six common errors) with `downloadGuide`/`downloadOpenApi` header actions streaming the real files. Sibling cross-links added both ways (Public Chat guide Reference section + its admin page's "Full reference & tools"). Tests: TC-ADM-091..094 (render+host, both downloads stream real files, error codes asserted against `ApiException` reality) + TC-ADM-070's page-coverage dataset extended. |
| 1.22.0 | 2026-12-14 | Claude | **Room export — read-only message API with per-room tokens (FR-REXT, DEC-107, API-247..250, TC-REXT-001..055)**: a customer-facing summarizer integration reads ONE room through ONE bearer token (`rex_`+64hex, sha256 at rest — equality lookup, no APP_KEY ciphertext), no session/workspace header. Migration `2026_12_14_000001`; `RoomExportToken` model + `RoomExportTokenService` (issue/revoke + audit); `VerifyRoomExportToken` middleware (alias `export.token`, fail-closed order, archived ws still reads); machine-tier `GET /export/rooms/{room}/messages` (API-041 cursors, no viewer overlay, `room_export.messages_read` audit per sweep); member-tier management API-248..250 (masked list, one-time plaintext, idempotent revoke by room+id); Filament `RoomExportTokenResource` (issue via CreateAction `->using()` + one-time persistent notification, Revoke, Rotate with future-expiry carry-over); errors `REXT_TOKEN_INVALID`/`REXT_TOKEN_EXPIRED`/`REXT_ROOM_MISMATCH`; named limiters `export-read` (sha1(bearer)-keyed) / `export-issue`. API + Filament only — no web/mobile UI (phase 2); openapi.yaml 1.2.0 with `roomExportToken` securityScheme. Deploy: api image + migration. |
| 1.19.2 | 2026-10-12 | Claude | **Push can be enabled by a second account on the same browser (FR-NOTI-001, DEC-103, TC-NOTI-064..065, TC-CORE-076..080)**: the web device id is now per user instead of per browser profile, `DEVICE_FORBIDDEN` triggers one re-mint-and-retry, API-070 checks ownership before writing and moves a push token off any other device row (fixes a `500` on a re-minted id). Web + API change; mobile unchanged (same shape, flagged in DEC-103). Deploy: api + worker + scheduler + nginx images. |
| 1.19.1 | 2026-10-10 | Claude | **Avatar click -> profile popup -> Chat 1-1 (FR-PROF-009, FR-ROOM-001 second entry point, DEC-101, DEC-102, TC-CORE-PROFPOP-001..005, TC-WEB-PROFPOP-001..017, TC-ROOM-102..104)**: web-only popup from a sender avatar/name in group rooms (modal dialog, bottom sheet at <=760px, 24px avatar at that width); one DM action reuses the existing normal DM or `POST /rooms`; `rooms.dm_key` unique index becomes `UNIQUE(workspace_id, dm_key)` (migration); shared `AI_BOT_USERNAME`, `RoomRosterMember`, `profile.*` i18n (th/en). `createDm` behaviour for suspended targets is unchanged. |
| 1.19.2 | 2026-10-11 | Claude | **Profile sheet on mobile (FR-PROF-009 mobile slice, TC-MOB-PROFPOP-001..011, -D01)**: Expo room screen gains a 28px sender avatar and tappable name in non-DM rooms that open a bottom-sheet profile with Chat 1-1 (logic in `src/profile/dm-flow.ts`, same rules as web: reuse cached DM, one POST, dispose wins, workspace guard). Mobile jest config now ignores TS2823 (JSON import attributes in `packages/shared/src/i18n.ts`), which had made 4 suites fail to compile. Not device-tested. |
| 1.16.6 | 2026-09-30 | Claude | **Profile photo — still or animated GIF (FR-PROF-006, API-009 amended, EVT-087, DEC-088, error `AVATAR_INVALID`, setting `upload.avatar.max_bytes` 5 MB, TC-PROF-006..019, TC-CORE-AVATAR-001..009, TC-WEB-AVATAR-001..010)**: API — PATCH /me validates the avatar id (own, `kind=avatar`, ready; else 422 `AVATAR_INVALID`), `null` removes; `AvatarUrls` serializes `avatar {sm, md, animated}` with hour-rounded expiry on every user payload (eager-loaded, query-count guarded); EVT-087 `user.updated {user_id}` to every active workspace + EVT-086 on change only; replaced avatars become purgeable orphans; no avatar in pushes. Shared types: `UserAvatar`, optional `avatar` on `UserStub`/`ReadStatusEntry`, `api-client.updateMe()`. chat-core: `checkAvatarFile`, crop math (`clampCrop`/`panCrop`/`zoomCrop`/`cropSourceRect`/`cropOutputSize`), `avatarSource`, `MessageStore.updateSenders`. Web: `Avatar` renders photos over initials (circle, lazy, error → initials, reduced motion → static `sm`) at every call site (messages, room list, chat header, members, read receipts, forward picker, mention list, account trigger); account-menu editor dialog (drag/pinch/wheel/keys + zoom slider crop → webp ≤1024 px; GIF uploaded untouched with animated preview; paste/drop; progress ring; remove with confirmation; th/en errors; 44 px targets; light/dark; bottom sheet ≤520 px); workspace `user.updated` refetches people/rooms/messages and re-stamps loaded senders, private `user.updated` refreshes the session user. |
| 1.16.5 | 2026-09-30 | Claude | **Privacy mode — masked notifications + app-lock password re-check (FR-NOTI-008, FR-NOTI-009, API-236, DEC-087, TC-NOTI-040..053, TC-AUTH-039..043)**: new `user_notification_settings.privacy_mode boolean default false` (migration `2026_09_30_000001`, **deploy needs `php artisan migrate --force`**), accepted by API-072 and exposed in `GET /me` `settings.notification`. While on (RECIPIENT's setting), every server-built notification is content-free: title "Banana Chat", body = generic line by kind (message/photo/video/file/call/mention) in `users.locale`, no room/sender name or text in any FCM sub-block or the `data` copies — masked upstream of `FcmPushSender` in `PushDecisionService::payload` (+ mention kind via `NotifyMessage`'s mentioned list), `NotifyPublicChatMessage` (customer_name masked), with wording centralized in new `PrivacyMasker`; mention/added_to_room/ticket_due feed rows created while on store no snippet/room_name/title; `collapse_key`/opaque ids kept for grouping and deep links; `preview_in_push` unchanged when off. New `POST /api/v1/me/verify-password` (API-236, auth+account.active only, outside `password.fresh`) does a pure `Hash::check` against `password_hash` — 204 / 422 `INVALID_PASSWORD` / 429 via dedicated `verify-password` limiter (8/min per user id+IP, registered beside `login`), no token side effects, password never logged. `packages/api-client`: `notificationSettings` gains `privacy_mode`, new `verifyPassword()`, `me()` typed via new shared `NotificationSettings` (`packages/shared`). Web: cold-start flag mirror, synchronous hide cover, every-return password verification (explicit trusted picker exception), sign-out clears mirror, optimistic settings toggle with rollback, stale-read invalidation and cross-device user.updated nudge/refetch without interrupting active typing (TC-AUTH-PRIVACY-001..011, TC-WEB-PRIVACY-001/010..022). Alert kind mapping now shares the privacy vocabulary; EVT-086 user.updated fires on privacy settings changes only. Tests: 16 new in `tests/Feature/Notification/PrivacyModeTest.php`, masking mutation-tested (breaking the mask reddens all 8 masking tests). Full suite 622 passed / 1 failed (TC-NOTI-026, pre-existing, identical on main) / 2 skipped; both packages' typecheck green. |
| 1.16.4 | 2026-09-30 | Claude | **Background call/meeting survival on mobile web (FR-CALL-009, DEC-086, TC-CALL-040..042, TC-MEET-011)**: participant join tokens now use `calls.token_ttl` (default 6 h, `CALLS_TOKEN_TTL`; admin/Twirp tokens stay 60 s) so a backgrounded phone's reconnect passes `/_call_auth`; MediaPanel rejoins non-terminal disconnects with fresh credentials (`refreshCredentials` prop wired to `joinCall` and meeting resume-join — no duplicate participant, rotated secret re-stored) using 1/2/4/8 s backoff, ≤6 attempts, immediate retry on visible/pageshow/online, "Reconnecting…" header status; mobile browsers skip the Web Audio boost graph (OS suspends it in background) while desktop resumes an interrupted context; new `background-keepalive.ts` registers Media Session (hangup/toggle-microphone), Wake Lock and OS-mute microphone restoration; Safari `audioSession=play-and-record`. Decision logic (`classifyDisconnect`, `reconnectDelayMs`, `shouldGiveUpReconnect`, `isMobileBrowser`) in `packages/chat-core` with 5 Vitest tests (suite 227 passed); Pest adds TC-CALL-040/041 and TC-MEET-011. |
| 1.16.3 | 2026-09-26 | Claude | **Room bot rolling summary (FR-AI-021, DEC-085)**: new table `ai_room_summaries` (migration `2026_09_26_000001`), job `CompactRoomContext`, setting `ai.room_bot.summary_enabled`. Tests (11 new in `RoomToolsTest`): rolls only already-sent lines; summary above raw lines with covered lines not repeated; secret room none; delete/edit drop it; mass-update backstop; moderated room; edited-after-sent excluded; AI gate re-run; history 0 → mention alone; Thai clip. Each guard mutation-tested (removing it reddens its test). Full suite 624 passed / 1 failed (TC-NOTI-026, pre-existing). **Deploy needs `php artisan migrate --force`.** |
| 1.16.2 | 2026-09-26 | Claude | **Room bot context trimmed (FR-AI-021, DEC-084 follow-up)**: `ai.room_bot.history_messages` default 20 → 10 (no stored override on staging/prod, so the default applies); bot notices tagged `metadata.bot_notice` and excluded from the next mention's context (legacy rows by exact text); trailing truncation/failure notes stripped from the bot's own earlier answers. Tests: busy-room cap, tagged + legacy notice, stripped note, `stripNotes`/`isNotice` unit; the two behaviour tests fail on the 1.16.1 builder. Full suite 613 passed / 1 failed (TC-NOTI-026, pre-existing). |
| 1.16.1 | 2026-09-26 | Claude | **Room bot answers only the message that called it (FR-AI-021, DEC-084)**: room history moved from ~20 separate `user` turns into a background transcript in the system prompt; the mention is the single `user` turn. Fixes the bot replying to every recent line in a busy group. Tests: FR-AI-021 block in `RoomToolsTest` rewritten for the new shape plus a busy-room case; all four fail on the old builder. Note: that block had been failing on every local run because the api container exports `QUEUE_CONNECTION=redis`, which beats phpunit.xml's forced `sync` — run Pest with `-e QUEUE_CONNECTION=sync` as well as `DB_DATABASE`/`CACHE_STORE`. Full suite 610 passed / 1 failed (TC-NOTI-026, identical on main). |
| 1.16.0 | 2026-09-26 | Claude | **Forward messages (FR-MSG-011, API-047, DEC-083)**: `POST /messages/forward` copies messages from one room into up to `message.forward_max_rooms` rooms, each copy sent by the forwarder with `forwarded_from` (original author, chain-collapsing); attachments copied to new storage objects; secret source refused, secret target allowed; forwarded messages not editable, no mentions/bot trigger; idempotent via `client_forward_id`; audit `message.forwarded`. New settings `message.forward_max_messages`/`message.forward_max_rooms`, error `MSG_FORWARD_INVALID`. Web: Forward action + multi-select room picker + "Forwarded from" header; mobile renders the header. TC-MSG-061..071, TC-WEB-078..080. |
| 1.15.20 | 2026-09-23 | Claude | **AI chat composer input rendered at 22% width — fixed and guarded (FR-AI-003, DEC-078, TC-UI-013; CSS/markup only, no DEC)**: on `/ai/:id` the composer's textarea measured 183×61 inside its 832×75 pill (22.0% fill) with `flex-grow:0`, a visible `resize:vertical` grabber, and a pill 19px taller than the room's — the field hugged the left edge with the send button stranded mid-row and ~75% of the pill empty. Root cause: `.bc-compose-box textarea` (index.css) never owned `flex`/`resize`; the room composer only looked correct because `Composer.tsx` carries `flex-1 resize-none` as Tailwind utilities on the element itself, and `AiChatPane.tsx`'s textarea carries no className at all. The same DEC-078 note that says the AI pane "reuses the chat shell's composer classes" is exactly what made this invisible — reusing the class got the pill, not the field inside it. Fixed in CSS rather than by adding utilities to the AI element, matching the in-repo precedent `.bc-pchat-compose-box textarea` (public-chat.css:189), which has always declared `flex:1; resize:none` itself — so the public chat composers, whose textareas are likewise className-less, were never affected. Verified no-op for the room composer (87.3% fill before and after, byte-identical geometry) since its utilities already said the same thing. Also aligned `rows={2}` → `rows={Math.min(5, draft.split('\n').length)}` (matching `Composer.tsx` exactly), which closes the remaining 75px-vs-56px height gap and lets the field grow 1→5 rows, and gave the textarea an *explicit* accessible name (it previously had none of its own and fell back to the placeholder). UX/UI designed and reviewed with Codex CLI over three rounds per this task's process requirement. Round 1 independently confirmed the root cause, chose dynamic rows over keeping `rows={2}` ("the explicit request for consistency wins"; public chat's own `rows={2}` is a different component, not the precedent here), and confirmed the send button, disabled state, focus ring and mobile overrides needed no change. Round 2 verified the applied patch and caught two real gaps: the first version of TC-UI-013 asserted only geometry, so reverting either JSX change still passed green — now covered by two further tests asserting rows 1→3→5 and the `aria-label` in both consent states. Round 3 then caught that even those were under-strength, twice over: `toHaveAccessibleName(/.+/)` is tautological because a bare `placeholder` already supplies an accessible name, and a merely *non-empty* `aria-label` still passes if the conditional is reverted to a fixed string. Both assertions are now `aria-label === placeholder`, compared against the live attribute rather than a literal (the ui fixture runs in Thai), with the un-consented state — reachable via a new `installChatFixture(page, { aiConsented: false })` option that defaults to `true` so the 19 pre-existing tests are untouched — as the case that separates a conditional label from a fixed one. All three halves were mutation-tested: reverting `rows` to 2, deleting the `aria-label`, or pinning it to `text('ai.placeholder')` each turns a test red, the last failing *only* the consent case with `Expected "ต้องให้ความยินยอมก่อนใช้ AI` / `Received ถามอะไรก็ได้...` — i.e. the exact defect: a screen reader announcing "ask anything" on a composer that cannot be typed in); and a fixed `aria-label` would have *overridden* the placeholder as the accessible name, hiding the consent-required instruction from a screen reader while sighted users could still read it — the label is now the same conditional string as the placeholder. Result: AI composer 92.5% fill, `resize:none`, pill height 56px, identical to the room (the remaining 5pt width difference is the room's 38px attach button plus the pill's 6px gap, which the AI composer has no equivalent of — `chat.css:147`; the 44px figure is the ≤767px touch-target override at `chat.css:248`, which is why the same test's 390px case needs a lower floor). **Found but NOT fixed (pre-existing, out of scope)**: `AiChatPane.tsx`'s `onSubmit` guards only empty content, so pressing Enter while an answer is streaming still calls `send()` and clears the draft before the backend rejects it with `AI_GENERATION_IN_PROGRESS` — `canSend` already encodes the right condition (`liveStream === null`) but is only applied to the button, not the Enter key. Verified: e2e UI suite 23/23 (19 pre-existing + 4 new TC-UI-013 at 390px/1440px/rows/consent), production Vite build green with the built bundle carrying `.bc-compose-box textarea{resize:none;...;flex:1}`, web typecheck clean, lint unchanged (warnings only, all pre-existing and in files this change doesn't touch), e2e regression 4/5 with the one failure being the long-documented AI-assistant flake — proven pre-existing again this session by reverting both source files to clean `main` and reproducing the identical `TimeoutError ... getByTestId('ai-composer-input')` before restoring. |
| 1.15.19 | 2026-09-22 | Claude | **New `/admin/public-chat-integration` page — a concise Public Chat integration guide for humans and AI agents (FR-ADM-016, documentation only, no DEC)**: `PublicChatIntegration` Filament page (System group, "Public Chat guide") summarises choose-your-tier guidance, before-you-start, the 5-step ticket-to-conversation flow, one full worked API-200 request/response (host derived from `config('app.url')`, so it reads correctly on both staging and prod), the HMAC canonical string, and the 6 most-hit error codes — with two header `Action`s streaming the exhaustive, code-verified `apps/api/resources/docs/public-chat/README.md` and `openapi.yaml` directly, rather than re-typing their content, so there is exactly one place each fact can drift. **Infra fix required to make this possible**: the guide's whole tree (32 files: `README.md`, `examples/`, `bruno/`) moved from repo-root `docs/integration/public-chat/` to `apps/api/resources/docs/public-chat/` — the prod build context is `apps/api` (`infra/docker-compose.prod.yml` + `Dockerfile.prod`'s `COPY . .`), and repo-root `docs/` is outside it, so a page trying to serve the un-moved file would 404/500 in prod despite working on a dev box with the whole repo mounted. UX/UI designed with Codex CLI (page structure, content split, decision to download-not-duplicate) and independently verified against the running code before and after implementation. **Four accuracy fixes applied to the moved guide itself** (prose only, verified against the actual controllers/services, not the aspirational spec — same "code is the source of truth" discipline as 1.15.2): (1) §5.1's "customer_name/provider_name truncated to 120 chars, silently" was backwards — `PublicChatPartnerController::store()`'s `max:120` validation runs BEFORE the sanitiser and rejects anything over 120 with `422`, so the sanitiser's own truncate-to-120 branch is unreachable through this API (stripping/collapsing whitespace can only shorten a string, never grow it past a validated-≤120 input); (2) §3.2's "a room cannot sit in any status other than `new` with a null assignee" is true only of the agent transition surface (API-224 / FR-PCHAT-009's own guard) — `PublicChatService::close()` (API-202, partner) sets `status=done` directly with no assignee check, so an unclaimed room closed by the partner is `done` with `assigned_to: null`, which is normal, not a bug; (3) §3.3's HMAC flowchart's "all four headers well-formed?" node only actually validates the *shape* of `X-PChat-Key`/`Timestamp`/`Nonce` — a malformed `X-PChat-Signature` is never format-checked there, it reaches the HMAC comparison and fails as `401 API_SIGNATURE_INVALID`, not `API_KEY_INVALID` (confirmed against `VerifyPublicChatSignature`'s own docblock, which states this exception explicitly); (4) §5.1.1/§6's "a live socket cannot outlive the link" overstated the guarantee — expiry blocks *new* HTTP requests and channel re-auth (`PublicChatVisitorController::resolve()`), but nothing evicts an already-subscribed Reverb channel: `PublicChatMessageWriter::broadcastMessage()` has no expiry check, and an agent CAN still write to an expired-but-open room (only `isClosed()` gates agent sends, not `isExpired()`), so an already-open visitor tab keeps receiving live messages past its link's `expires_at`. **Note for a future task**: finding (4)'s exact phrasing ("a live socket cannot outlive the link") also appears verbatim in FR-PCHAT-012 and in `PublicChatVisitorController::broadcastAuth()`'s docblock — both left untouched here (out of this task's scope, and this task's verification was static code reading, not a live multi-client socket test) but worth a dedicated look. **A second, separate discrepancy surfaced by Codex CLI's round-2 verification**: `PublicChatAgentController::markRead()` (API-228) has no `$this->gate->assertEnabled()` call, so it is NOT actually gated by `publicchat.enabled` — but FR-PCHAT-034 explicitly lists "read pointer" among the agent writes that should 503 while the switch is off. Confirmed by reading the method directly (no gate call anywhere in it, unlike every sibling agent-write method). Not fixed here — it's a behavioral code-vs-spec question (silently 503-gating a previously-ungated endpoint is itself a behavior change needing its own DEC and test), not a documentation fix; this page's own "Before you start" copy was reworded to stop implying every write is gated, pending that decision. **Pre-existing regression found and fixed in passing**: `tests/Feature/PublicChat/AdminTest.php`'s two `FR-PCHAT-033` tests (unrelated to this task, last touched before FR-ADM-015 shipped in 1.15.18) were red — both independently iterate `SettingsService::DEFAULTS` and didn't know about the `branding.logo_path` exception `AdminExpansionTest.php`'s `TC-ADM-071` already carries; same one-line skip applied to both, now 193/193 across `tests/Feature/Admin` + `tests/Feature/PublicChat`. Verified: 4 new Pest tests (TC-ADM-087..090 — page renders, both downloads stream the real moved files, the common-errors table's codes are asserted against reality so a renamed code fails the test), Pint clean, full Admin+PublicChat suites 193/193. |
| 1.15.18 | 2026-09-22 | Claude | **Admin-configurable system logo, and the browser tab title now follows the active workspace (FR-ADM-015, DEC-082, API-234/235)**: new "Branding" section (a dedicated `FileUpload` field, not the settings page's generic per-key auto-form) lets a system admin upload/replace/remove the installation's logo — PNG/JPEG/WebP, 2MB cap, stored on local disk under `branding/` (never the `public`/S3 disk: this app's `/storage/` route proxies MinIO, and the per-workspace `Attachment`/`WorkspaceScope` pipeline has no meaning for an asset with no owning workspace). Two new public, pre-auth endpoints (`GET /api/v1/app-config` → `{logo_url}`, `GET /api/v1/branding/logo` → the bytes, `Cache-Control: immutable` cache-busted by the setting's own `updated_at`) since the mark has to render on `/login` and the public `/join/:token` page before any session exists. New `Logo.tsx`/`useAppConfig.ts` render the uploaded image (object-fit: contain, no crop, its own white tile — yellow stays reserved for the built-in Banana fallback) in place of the hand-drawn mark on the rail button, mobile top bar, login wordmark, and `JoinInvitePage`'s header, falling back to the Banana SVG on missing config OR image-load failure without changing layout. Separately, `unreadTitle()` (`packages/chat-core`) now takes the active workspace's name and uses it as the title's trailing label instead of a hardcoded "Banana Chat" — the unread count itself is completely unchanged (still the cross-workspace sum per FR-NOTI-007), so `(7) TryCatch` replaces `(7) Banana Chat` only when a workspace is actually selected; logged out or no active workspace still falls back to the product name. UX/UI designed and reviewed with Codex CLI across three rounds (design brief → implementation review → final confirmation) per this task's process requirement. Round 1 fixed the exact title-count semantics (keep the cross-workspace sum, swap only the label) and locked the per-surface sizing/tile rules. Round 2 caught a real functional bug: the FileUpload field's Livewire state was never cleared after `save()` or the `removeLogo` action, so uploading a logo, saving, removing it, then saving again with no new file picked would write the already-deleted path straight back into the setting — fixed by explicitly clearing that field after both actions, with a dedicated regression test (TC-ADM-083) reproducing the exact sequence live. Round 2 also caught a CSS miss in an early pass: only the inner 32×32 logo slot went white, leaving the outer 40×40/42×42 button's pre-existing yellow background as a visible ring around the uploaded mark — fixed with `.bc-brand:has(.bc-logo-mark.has-logo){background:#fff}` in both `chat.css` and `index.css` (needed in both: the rail button is `.bc-app`-scoped at 40px, the login wordmark's `.bc-brand` is the unscoped 42px base rule, and neither alone covers both contexts). Round 3: SHIP. Verified: 8 new Pest tests (TC-ADM-071a, TC-ADM-080..086 — upload/serve/cache-bust, remove deletes the file and reverts both endpoints, the exact stale-field repro, replacing a logo deletes the old file, the header action hides itself with nothing set, audit trail), the pre-existing TC-ADM-071 ("every setting has a form field") updated with a documented exception for this one file-backed key, plus 45/45 across the full Admin test files with dev data confirmed untouched (`docker compose exec -T -e DB_DATABASE=orgchat_test ...`, the isolation fix documented in 1.15.17). Frontend: chat-core vitest 222/222 (2 new `unreadTitle` cases), web typecheck/lint clean (no new warnings beyond the pre-existing baseline), e2e regression 5/6 (the 1 failure is FR-AI-002/003's pre-existing, unrelated-to-this-feature flake, reproduced identically on a clean `main` with zero branding changes present via a stash round-trip), e2e UI suite 19/19 clean on a second run (one transient flake on the first run reproduced as passing in isolation, confirming it wasn't a regression). |
| 1.15.17 | 2026-09-21 | Claude | **Owner/admin invites new members via a one-time QR/link (FR-AUTH-008, FR-WS-006, DEC-081, API-230..233)**: NG3 amended (not deleted, same discipline as DEC-060/061) to carve out exactly an owner/admin-issued, single-use, 24h-expiring invite token — no general public sign-up. New `workspace_invites` table (`token_hash` sha256, never plaintext, unlike `public_chat_rooms.code`); `WorkspaceInviteService::issue/revoke` (permission check inlined, matching `RoomPolicy::isWsAdmin`'s style since no `WorkspacePolicy` class exists); `RedeemInviteAction` does the atomic `lockForUpdate()` claim, creates the `User`+`WorkspaceMember` row, and logs the invitee in via `LoginAction::establishSession()` (reused directly, not duplicated) — response shape matches `/auth/login` exactly. Frontend: new "เชิญสมาชิกผ่าน QR" account-menu item (owner/admin only, `currentWorkspace.role` gate) opens `InviteQrDialog` (explicit "generate" step, not auto-issued on open; QR rendered client-side via the new `qrcode` dependency; live expiry countdown; copy-link; revoke-with-confirmation; the current invite is kept in `AppShell` state per workspace so reopening the menu shows the still-live invite instead of minting a new one, and is revalidated against the public preview endpoint on every reopen so a since-consumed-or-revoked invite never renders as falsely scannable) and a new public `/join/:token` page (outside `<EchoProvider>`/`<CallProvider>`, matching `PublicChatVisitorPage`'s established placement) with a registration form, browser-locale detection (there is no signed-in user yet to read a locale from, and the created account's `locale` now matches whichever language the form was actually filled in, rather than a hardcoded default), and per-field error mapping for all six invite/auth error codes. Username creation on this new path enforces §4.1's `[a-z0-9._-]{3,32}` format via a real validation rule — the legacy login/admin-creation paths only ever had a `max:64` check and a Filament helper-text hint, never an enforced regex; this new surface does not inherit that gap. UX/UI consulted and reviewed with Codex CLI per this task's process requirement, across two rounds: first pass caught a CSS specificity bug on the primary button (`.bc-message-menu button` (0,1,1) beat a bare `.bc-invite-primary` (0,1,0), fixed by scoping under `.bc-message-menu .bc-invite-primary` — the same pattern `.bc-message-menu .is-destructive` already uses) and non-localized expiry units ("23h 59m" mixed into Thai copy); second pass required the reopen-revalidation behavior above, explicit revoke-failure messaging (was silently falling back to "ready" as if nothing happened), the locale-consistency fix, accessible field-error wiring (`aria-describedby`, focus-on-invalid-field), and the stricter username format. Verified: 17 new Pest tests (issue/revoke permission gates, cross-workspace 404, preview is non-consuming, single-use enforcement, weak-password/duplicate-username/format rejection, locale round-trip) plus a genuinely concurrent proof — 4 real simultaneous HTTP connections against the same token, exactly 1 succeeded, 3 got `409 INVITE_ALREADY_USED`, 0.28s wall-clock (not Pest's sequential-only in-process client), dispatched across the dev API's real 8-worker `php -S` pool (`PHP_CLI_SERVER_WORKERS=8`, confirmed via 9 distinct PIDs in `ps aux` — genuine multi-process concurrency, not one listener queueing requests) — confirming `lockForUpdate()` race-safety under actual concurrency, not just replay-after-the-fact. Manual E2E: full desktop + 390px flows for issue → QR → copy → revoke-confirm → keep → reopen-shows-same-invite, a plain `member` (two different accounts) confirmed NOT seeing the menu item, a brand-new visitor scanning through to registration → auto-login → landing in the workspace on mobile, and — specifically targeting the reopen-revalidation fix — an invite issued in one browser tab then revoked out-of-band from a second, independent session (bypassing the UI's own revoke path entirely, so the first tab's in-memory cache stays genuinely stale): reopening the dialog in the first tab does not render the now-invalid QR, correctly shows the revoked state, and offers "generate" again. **Separately discovered and reported**: the Makefile's own `test` target (`db-test` → `cd apps/api && ./vendor/bin/pest`) runs Pest **on the host** against the host-mapped Postgres port (`127.0.0.1:5433`), which is exactly why `phpunit.xml` pins `DB_HOST=127.0.0.1`/`DB_PORT=5433`/`DB_DATABASE=orgchat_test` with `force="true"`. This task instead invoked Pest via `docker compose exec api ...` (inside the container) as a matter of habit — and `docker-compose.yml`'s `api` service `environment:` block sets `DB_DATABASE=orgchat`, `CACHE_STORE=redis`, `QUEUE_CONNECTION=redis` in the container's OS environment. Laravel's `env()` reads `$_SERVER`/`getenv()` before honoring PHPUnit's `force="true"` (which only calls `putenv`/`$_ENV`), so the container's own env wins and `RefreshDatabase` silently ran against the live `orgchat` database instead of `orgchat_test` — wiping seed data twice during this task, both times caught immediately and restored via `migrate:fresh --seed`. Root-caused and confirmed fixed in-session: passing `docker compose exec -T -e DB_DATABASE=orgchat_test -e CACHE_STORE=array -e QUEUE_CONNECTION=sync -e SESSION_DRIVER=array api ./vendor/bin/pest ...` (explicit overrides at the `exec` layer, which do take precedence) resolves to `orgchat_test` and leaves `orgchat`'s row count unchanged before/after a full run of this feature's 17 tests. Not a code change in this feature's scope — flagged to the user as a docs/tooling gap: running Pest inside the container needs either these explicit `-e` flags or, simpler, always using the Makefile's host-side `make test`. |
| 1.15.16 | 2026-09-21 | Claude | **Read receipts for DM and group chat (FR-READ-002, FR-UI-MB-003), plus bottom-anchoring the message actions toggle (FR-UI-MB-004, DEC-078)**: DM now shows "อ่านแล้ว" under our own latest message when the other member's `last_read_seq` reaches it; group shows "อ่านแล้ว N คน" as a tappable trigger opening a reader-list dialog (avatars + names), both reusing the already-implemented, room-type-agnostic `GET /rooms/{id}/read-status` endpoint (API-046) — no backend change was needed, only enabling the existing query for group rooms and rendering `read_by` minus self. New `ReadReceiptTrigger`/`ReadReceiptDialog` (`ReadReceipt.tsx`): the trigger is stateless and safe to unmount per-message, while the dialog's open/entries state is lifted to `ChatView.tsx` and rendered once outside the message `.map()`, so sending a new own message (which changes which message is "latest" and unmounts that message's trigger) cannot also unmount an already-open reader dialog — verified by opening the dialog then posting a message via a same-page authenticated `fetch()` (simulating another tab) and confirming the dialog kept its frozen snapshot. The reader dialog's backdrop click uses the same bounding-rect guard as `MessageItem`'s existing action menu, not a bare `target === currentTarget` check, so clicking the dialog's own padding doesn't close it. Separately, `.bc-message-actions-toggle` moved from vertically centered (`top:50%`) to bottom-anchored (`bottom:0`) so it stays reachable on long/multi-line bubbles; grouped consecutive touch-target spacing increased from 4px to 6px at `@media (pointer:coarse)` so two stacked 44px targets don't approach overlap. UX/UI consulted and reviewed with Codex CLI per this task's process requirement — final verdict **SHIP** after two rounds fixed the dialog-unmount issue above and a WCAG contrast failure (both the new group trigger's `#8a94a0` and the pre-existing DM "Seen" `text-slate-400`, 2.84:1/2.36:1, switched to `var(--chat-muted)` at 4.69:1). Verified: chat-core vitest 221/221, mobile jest 45/45, e2e regression 6/6, e2e UI suite 19/19, plus a dedicated mobile (390px) run confirming the trigger, bottom-sheet dialog, Escape-to-close, and composer re-enabling after close. |
| 1.15.15 | 2026-09-20 | Claude | **Fix the in-room `@ai` disclosure banner breaking mid-word on phones (FR-AI-021, DEC-078)**: `.bc-chat-ai-notice a`'s `max-width: 60px` in the mobile media query was sized for the English label ("AI & privacy") and forced the Thai label ("AI และความเป็นส่วนตัว") to wrap inside itself, splitting "ความ" from "เป็นส่วนตัว" onto separate lines disconnected from the rest of the banner. Deleted the fixed width and added `white-space: nowrap` to the link plus `min-width: 0` to the message span, so only the message wraps and the link always moves as one unbroken unit. Verified at 320/390/768/1440px; UI suite 19/19 (TC-UI-001/012 overflow gate at 320/390/1440 with a `type:'group'` fixture, so the notice is exercised); regression `login → Engineering room` 1/1 on real data. Only `.bc-chat-ai-notice` rules changed. |
| 1.15.14 | 2026-09-20 | Claude | **Redesigned rail/sidebar/workspace chrome now applies everywhere, not just chat surfaces (DEC-078/DEC-080)**: customer noticed `/search`, `/members`, `/meetings`, `/board` and `/public-chat` still showed the old rail (72px, `#29372f`) and sidebar (300px, off-white, default font) alongside an already-redesigned room list, because DEC-078 scoped the chrome to `.bc-chat-shell` (only `/`, `/rooms/*`, `/ai*`). Rescoped `chat.css`'s rail/brand/rail-links/sidebar/workspace/sidebar-footer rules (and their 768–1199px and mobile-width variants) from `.bc-chat-shell` to `.bc-app`, which every authenticated route renders; only the five `--chat-*` custom properties move with them, not the `color` declaration DEC-078 paired them with, to avoid bleeding into main-content styling on those five pages. Sidebar's 336px width is wrapped in `@media (min-width:1200px)` so it can't reach index.css's ≤760px overlay-drawer breakpoint (336+64 would overflow a 390px phone). No JSX or AppShell change: `chatSurface` stays exactly as scoped, since widening it would also have hidden the mobile drawer shade and disabled scrolling on `/board`/`/meetings`/`/members`. `/public-chat`'s queue table itself is unchanged. Verified: build clean; 6/6 regression + 19/19 UI suite passed (chat pages are byte-identical in effect — same specificity, same source order); manual before/after screenshots at 1440px and 390px for all five routes plus `/`. |
| 1.15.13 | 2026-09-19 | Claude | **AI Assistant redesigned onto the shared chat shell (FR-AI-001/007/020, DEC-078/DEC-079)**: `/ai*` now uses one sidebar — `AiConversationList` (new, styled like `RoomList`) replaces `RoomList` in `AppShell` for that route — and the pane reuses DEC-078's `bc-message`/`bc-message-bubble`/`bc-composer` classes instead of a separate Tailwind-only layout; search (FR-AI-020) and send/regenerate/edit-resend/version-switch/share are unchanged. Memories (FR-AI-007) moved from a client-only toggle to a real `/ai/memories` route after manual testing found it unreachable on mobile: `.bc-chat-shell.is-chat-list .bc-main{display:none}` hides the outlet at `/ai` on a phone and the toggle changed no `AppShell` class, so nothing showed the panel — the same failure mode independently found and fixed for the consent dialog, which now portals to `document.body` (matching `MessageItem`'s existing dialog pattern) instead of rendering inside the pane it can be hidden with. Also fixed during verification: conversation rows were rendering as inline 40px pills, not stacked list rows — buttons.css's generic button-geometry rule (specificity 1,1,1) beat `.bc-conversations .bc-room-row` (0,2,0) because the rows were `<button>`s; switched to `NavLink` (matching `RoomList`) and added the row class to buttons.css's existing `:not(:where(…))` opt-out; the composer's quota/usage counter was invisible (`.bc-compose-hint{display:none}` on mobile, unguarded) — moved it to its own `.bc-ai-compose-meta` class; the empty-conversation prompt and the memories panel's scroll region got the `flex:1`/`min-h-0` their flex-column parents need. **Local-only, not deployed**: the AI regression test needs an `ai_providers` row at `http://mock-ai:8787/v1` (model `mock-glm`) and `AI_ALLOW_PRIVATE_HOSTS=true` in `apps/api/.env`, or the DEC-075 SSRF guard blocks the docker-internal mock provider host and the suite reports 5/6 instead of 6/6 — see the note in `e2e/regression/web.spec.ts`. Full 6/6 regression + 19/19 UI suite passed after each round of fixes. Public Chat's staff queue intentionally out of scope for this pass — full-width filterable table by its own design, not a sidebar+list surface. |
| 1.15.12 | 2026-09-18 | Claude | **Account menu really fixed, verified against the running app**: 1.15.11's specificity fix could not have worked. `buttons.css` pins rail buttons with `#root :is(.bc-rail-links button, .bc-rail-bottom button, …)` — **(1,2,1)**, and an ID always beats the (0,3,1) class selector that was fighting it, so both items stayed 40–44px squares with `padding:0` and sat side by side. Fixed structurally: the rail icon geometry (index.css base, mobile and hover, plus the buttons.css touch-target rule) now targets **direct children** (`.bc-rail-bottom > button`), so a dropdown nested in the rail is no longer treated as a rail icon, and `.bc-account-menu button` / `.bc-account-trigger` are added to buttons.css's `:not(:where(…))` opt-out — the mechanism that file already provides, which costs no specificity. **Verified on the deployed app rather than a mock**: the earlier check used hand-written HTML with the compiled CSS, which did not reproduce the real cascade and wrongly reported success. Playwright now authenticates by seeding the `orgchat.refresh` token from an API login (the login form's inputs never become visible to automation), opens the real menu at 390px and measures it: items 186×40, stacked 741→781 and 781→821, `overlap:false`. Note for future UI checks on this box: only bold text renders in this headless Chromium, so a blank screenshot is a missing regular-weight face, not a CSS fault — confirm with `textContent` and geometry, or inject a system font for the screenshot. |
| 1.15.11 | 2026-09-18 | Claude | **Fix account-menu items overlapping on phones** (superseded in part by 1.15.12 — the first attempt chased specificity and could not work): the menu lives inside `.bc-rail-bottom`, whose `.bc-rail-links button,.bc-rail-bottom button` rule pins every descendant button to a 43px grid cell — and the mobile media query re-pins it to **37px later in the file at equal specificity (0,1,1)**, so `.bc-account-menu button` won on desktop and lost on phones. "Change password" and "Sign out" were both squeezed into a 37px box and rendered on top of each other. Rules are now scoped through `.bc-rail-bottom` (0,2,1) so they win inside and outside the media query, and restate `width`/`height`/`display` because the rail rule sets each. A first attempt using `min-width:0; width:max-content` for the phone case collapsed the panel to ~36px — the containing block is the ~37px `.bc-account` cell and `max-content` did not expand past it — so the mobile override keeps a real `min-width:200px` with `max-width:calc(100vw - 72px)`. Verified by rendering the real compiled CSS at 360/390/1440px and measuring: no overlap, no clipped text, not off-screen at any width. |
| 1.15.10 | 2026-09-18 | Claude | **Account menu so users can actually FIND change-password (FR-AUTH-004)**: 1.15.8 added a voluntary entry point but customers still reported they could not change their password. The cause was discoverability, not availability — it was an unlabeled lock icon at the bottom of a 56–72px dark rail beside Sign out, with only a `title` tooltip, which never appears on touch at all. Replaced with an account menu opened from the user's own avatar (the convention people already reach for), showing the display name and handle plus **text-labelled** Change password and Sign out items, dismissible by outside click and Escape. The standalone Sign out button stays in the rail for anyone used to it. The menu opens to the right of the rail and is bottom-anchored, because anchoring below a trigger that already sits at the bottom of the viewport would push it off-screen. Mobile needed no change: its entry is a labelled row under Settings, which was already discoverable. |
| 1.15.9 | 2026-09-18 | Claude | **Mobile parity wave 1 (TASK-MOB-006/007/009)**: closes the gaps a mobile user hits in the first five minutes. Every item is a pure client build against endpoints already compiled into the mobile bundle — no backend work. **Message actions**: long-press opens a sheet with Reply / Edit / Delete (the last two only on your own messages, since offering an action guaranteed to 403 is worse than hiding it); the composer gains reply and edit modes, and bubbles now render the quoted parent, an `edited` marker and a proper deleted tombstone. An edit is a direct PATCH rather than an outbox entry **on purpose** — the outbox exists so a NEW message survives being offline, and replaying an edit against a body that has since moved on would silently clobber someone else's change. **Attachments**: the upload pipeline (`createUpload` → PUT → `completeUpload`) already existed in `outbox-flusher` and `expo-image-picker`/`expo-document-picker` were already installed, but nothing imported them, so a mobile user could never attach anything; adds a picker, a staged-file strip and inline image rendering (`thumb_md` first — the original can be many MB and the list is inverted and virtualised). Attachment-only messages are allowed, matching §10. **Member directory + start a DM** (`app/members.tsx`): mobile previously had **no way to begin a conversation at all** — `rooms.tsx` could only open a room that already existed. **In-app notification centre** (`app/notifications.tsx`, FR-NOTI-006 / API-073): rows have been written server-side since PH2 and rendered on web since PH4, but a mobile-only user could not see mentions, room invites or ticket-due alerts unless a push happened to arrive. 24 new i18n keys in both en and th (key sets verified identical). Cover: mobile tsc clean, jest 40 passed, chat-core 194. |
| 1.15.8 | 2026-09-18 | Claude | **Users can change their own password (FR-AUTH-004)**: the endpoint, the web page and the mobile screen all already existed, but `/change-password` was reachable **only** through the forced flow — `AppShell.tsx`'s `must_change_password` redirect and `LoginPage`/`app/index.tsx`/`app/login.tsx` — so a user could never change their password voluntarily. Adds an entry point on both clients: a lock button beside Sign out in the web rail, and a Settings row on mobile (`settings.changePassword`, en + th). Also fixes a real defect the voluntary path exposed: mobile cleared the token and sent the user to `/login` after a successful change, but `ChangePasswordAction` revokes every **other** session and deliberately keeps the current one (`whereKeyNot($currentSession->id)`), so that re-login was never required by the server — mobile now returns to `/rooms`, matching web, which already stayed signed in. |
| 1.15.7 | 2026-09-18 | Claude | **PWA + Web Push background notifications (FR-NOTI-003, API-074, DEC-077)**: the web client can now notify with the tab closed, which a page-level `Notification` can never do. Adds a web app manifest with maskable icons and Apple touch meta (making the site installable, the precondition for iOS push), `public/firebase-messaging-sw.js` handling `onBackgroundMessage` + `notificationclick` (focusing an existing tab rather than opening a duplicate), FCM Web token registration wired into the existing "Enable desktop notifications" gesture, and **API-074 focus reporting from web for the first time** — the server's rule that a push is silenced for the room a device is actively reading was previously dead for web clients. Ships **dormant**: with no `VITE_FIREBASE_*` build vars every entry point no-ops, and the Firebase SDK is a lazy import so it stays out of the initial bundle (main chunk +4 kB). `webPushStatus()` distinguishes `needs-install` from `unsupported` so iPhone users get the Add-to-Home-Screen instruction instead of a dead end. Cover: 11 tests in `packages/chat-core/src/web-push.test.ts` (config completeness, the iOS gate, SW URL construction with the VAPID key withheld, device-id persistence including hostile storage). |
| 1.15.6 | 2026-09-18 | Claude | **Native OS notification popups in the web client (FR-NOTI-003 foreground branch, FR-NOTI-007, TC-WEB-030)**: `apps/web` had no `Notification` API usage at all. A popup now renders from the existing `.notification.alert` handler in `EchoProvider` — rendered *inside* that handler rather than as a second `channel.listen` for the same event, because laravel-echo's `stopListening(event)` with no callback unbinds every listener for it. Permission is requested only from an explicit button in `NotificationCenter` (TC-WEB-030: never on page load), with a distinct message when the browser has blocked it. Suppression reuses the server's eligibility decision (mute / mention-only / DND / self / system all resolve before EVT-063 is broadcast) and adds a client rule: no popup for the room you are currently looking at, now applied to **every** alert kind rather than only `message`. The popup shows the room name but **no message text** — EVT-063 is deliberately content-free, and defaulting to a generic body gives a desktop the same guarantee `preview_in_push=false` gives a phone. Dedupe and body text live in `packages/chat-core` as `DesktopNotificationGate` / `desktopNotificationBody` per the repo's platform-agnostic rule, deliberately **not** reusing `NotificationGate`, whose 1-per-second throttle is correct for an audio chime and would silently swallow a burst of popups. **This is the foreground branch only**: a page-constructed `Notification` dies with the tab, so background delivery on a phone still requires the service worker + Web Push workstream. Cover: 6 tests in `packages/chat-core/src/notification.test.ts` (dedupe, eviction, no-rate-limit contrasted against the audio gate, kind→body mapping). |
| 1.15.5 | 2026-09-18 | Claude | **Push delivery repaired (FR-NOTI-002/003, DEC-076)**: the notification pipeline was fully built and tested but delivered nothing. `FcmPushSender` migrated from the decommissioned legacy FCM endpoint to **HTTP v1** (OAuth2 service-account assertion signed with the existing `firebase/php-jwt`, token cached ~1h; no new dependency), now emitting the §10 `android`/`apns` blocks and stringifying every `data` value as v1 requires; dead tokens detected via `error.details[].errorCode` (404) instead of the legacy in-body `results[].error`. Credentials renamed to the Appendix A names `FCM_PROJECT_ID` / `FCM_CREDENTIALS_JSON` and added to `apps/api/.env.example`, where no FCM variable had ever appeared — the reason a dead push path went unnoticed, since an unset key short-circuits to a no-op (now logged at warning, not info). **`preview_in_push` now reads the recipient, not the sender**: the setting is a recipient-side privacy control and was inverted, so it governed other people's lock screens and never the owner's; `TC-NOTI-014` had codified the inversion and is corrected, with a new regression test asserting a sender cannot suppress a recipient's preview. Verified against a pristine `main` clone on identical infrastructure: 547 → **548 passed, 0 failed** (3072 assertions), Pint clean. |
| 1.15.4 | 2026-09-18 | Claude | **MinIO images repointed to quay.io; README rewritten as a deployment guide**: upstream removed `minio/minio` and `minio/mc` from Docker Hub (`pull access denied ... repository does not exist`), so **both** `infra/docker-compose.yml` and `infra/docker-compose.prod.yml` now pull `quay.io/minio/{minio,mc}:latest` — before this a fresh clone could start neither the dev stack nor the prod stack. Same upstream images and tags, no behavioural change, so no DEC. README replaced: it still described a PH1 MVP with AI, push, search, mentions, edit/delete, typing and mobile listed as deferred (all shipped) and had no deployment section at all. The new guide documents the silent-failure modes — `infra/.env` (compose `${VAR}` substitution, wins inside containers) vs `apps/api/.env` (bind-mounted, read by Laravel) with the authoritative list of compose-referenced variables; `apps/api/.env` needing to exist and be `chown 82:82` before the first `up`; the wizard's `127.0.0.1` prefill being wrong inside a container; `AWS_ENDPOINT` host-root under SigV4; `LIVEKIT_URL` taking no path; the LiveKit UDP-buffer sysctl, dual-edit TURN port, `use_external_ip` on dynamic WANs and `renew-certificate.sh`'s hardcoded lineage; and the Cloudflare 521/Origin-Rule fix with its 100 MB body cap and edge-IP rate limiting. |
| 1.15.3 | 2026-09-17 | Claude | **AI provider `base_url` accepts http (FR-AI-019, DEC-075)**: `/admin/ai-providers/create` no longer requires `https://` — the Filament field validates the scheme is exactly `http` or `https` and warns that an http hop carries the API key in cleartext; `OpenAiCompatibleProvider::guardHost()` enforces the same pair in **every** environment, replacing a condition that only applied under `production` and therefore let any scheme through elsewhere. Same commit closes an SSRF bypass that http made reachable: an IP-literal host skipped the private-range check because `gethostbyname()` echoes it back into the "resolution failed" branch, so `http://10.0.0.1` / `http://169.254.169.254` passed the guard; literals are now detected and checked directly. The private-range gate and its `AI_ALLOW_PRIVATE_HOSTS` opt-in are otherwise unchanged. Cover: `tests/Feature/Ai/AiProviderSchemeTest.php` (http/https accepted, non-http schemes refused in production *and* local, DNS-resolved and literal private addresses refused, opt-in honoured, loopback still allowed). |
| 1.15.2 | 2026-09-16 | Claude | **§8.10 and `apps/api/openapi.yaml` corrected against the shipped code (documentation only — no specced behaviour changes, therefore no new DEC).** Writing the partner integration guide surfaced that both documents described response shapes the FR-PCHAT-001..034 controllers never returned, so a client generated from the contract broke on the first call. THE CODE IS THE SOURCE OF TRUTH and the documents were moved to it for all 21 public chat routes. Envelope: no public chat endpoint uses the §7 `{data}` wrapper — every body is a top-level object keyed `room`/`rooms`/`message`/`messages`/`summary`/`attachment`/`auth`/`ok`. Tier 1: `code` is returned INSIDE `room` on API-200/203 (never a top-level `code`), API-201 alone returns `message_count` and alone skips the feature gate (DEC-067), API-202 returns the full room rather than `{status, closed_at}`, API-203 returns `{room, url}` rather than `{code, url}` and 409s on a closed room, and API-201/202/203 answer 410 `PCHAT_LINK_EXPIRED` for a soft-deleted room. Tier 2: `visitor_room` carries `id`/`expires_at`/`last_seq` and never `code`; `visitor_message` uses `display_name` and a boolean `deleted`; API-212 accepts `reply_to_message_id`; API-214 returns `{attachment:{id,status}}` only; API-215 rejects a wrong `channel_name` with **404 `PCHAT_ROOM_NOT_FOUND`, not 403**, and returns the raw `{auth}`; API-216 returns **202 `{ok:true}`, not 204**, and ignores its body. Tier 3: API-220 returns `{rooms, next_cursor}`, API-222 `{messages, last_seq}` with no `has_more_*`, API-223 `{message, room}`, API-226 **200 with the tombstone, not 204**, API-227 six counters under `summary` plus `feature_enabled`, API-228 `{room_id, last_read_seq, unread_count}` and no feature gate; `staff_room` has no `workspace_id` and no `code`; `staff_message` has no `reply_to_message_id`; the shipped agent typing route `POST /public-chat/rooms/{id}/typing` was missing from both documents and is now listed. Also documented explicitly: the `X-PChat-Nonce` charset/length `\A[A-Za-z0-9_-]{16,64}\z` and that a violation is 401 `API_KEY_INVALID`; the gate running before validation (503 precedes 422); `locale` accepting exactly th/en with a th default and 422 otherwise; the `meta` 8 KB cap being measured on `json_encode` output (~6 bytes per Thai character); 429 rendering as `RATE_LIMITED` with `details.retry_after_seconds` + `Retry-After`; `request_id` also returned as the `X-Request-Id` header; and routing-level 404s rendering as `NOT_FOUND`, never `PCHAT_ROOM_NOT_FOUND`. `openapi.yaml` `info.version` 1.1.1 → 1.1.2; new `PublicChatRoomPartnerCounted`, `PublicChatAttachment` and `PublicChatUploadTicket` schemas. |
| 1.15.1 | 2026-09-16 | Claude | **Security round on §5.18 public chat, plus one pre-existing edge leak (DEC-072/073/074)**: DEC-072 — browser-executable uploads refused outright on the public chat surface (visitor API-213 and agent API-225 tickets), internal uploads keep the specced FR-MEDIA-004/005 SVG behaviour and are protected by the forced `Content-Disposition: attachment` + neutral `Content-Type` now signed into every presigned GET and applied identically on the local-disk route; DEC-073 — `PurgeExpiredUploads` gains a second sweep reclaiming completed-but-unreferenced public chat attachments after 24 h (§4.3 row updated), referenced and internal attachments never touched; DEC-074 — a zero-delta status transition emits no visitor system row and no visitor EVT-081 frame at all, closing the timing side-channel that revealed a `problem` flag, with staff still seeing the true transition (FR-PCHAT-007/009/020, FR-MEDIA-004, API-213/224/225, EVT-081 and TC-PCHAT-032 amended to match; §4.3 `PurgeExpiredUploads` row extended). `infra/nginx/prod.conf`: `error_log /dev/null` added to `^~ /support/`, matching its `/api/v1/public-chat/` and `/rtc` siblings, and a new `^~ /api/v1/public-meetings/` block giving the **shipped FR-MEET capability code** the same treatment — its access line was already redacted by the `banana_edge` log_format but the error line still wrote the 64-hex code verbatim. |
| 1.15.0 | 2026-09-16 | Claude | §5.18 / FR-PCHAT-001..034 / DEC-060..071 / API-200..203, 210..216, 220..228 / EVT-080..085 / TC-PCHAT-001..051, TC-CORE-061..068, TC-WEB-072..077: **public support chat**. NG5 and NG6 amended (not deleted) in §1.3 and Appendix C to carve out exactly a single-conversation capability-link visitor and a create/read-status/close/rotate-only HMAC partner API. New `public_chat_api_keys` / `public_chat_rooms` / `public_chat_messages` / `public_chat_message_attachments` / `public_chat_reads` tables in an isolated bounded context (no `rooms`/`room_members`/`messages` row, no new `RoomType`); `attachments.uploader_id` becomes nullable with `public_chat_room_id` and `attachments_owner_chk`. Adds §6.5, the `PCHAT_*`/`API_*` error codes in §7.1, §8.10 and the partner secret stored encrypted under APP_KEY rather than hashed (DEC-062). Ships disabled by default (DEC-071). |
| 1.14.0 | 2026-09-16 | Claude | §5.17 / FR-WEB-001 / DEC-058 / TC-WEB-071: 16px computed-font floor on `(pointer: coarse)` editable controls so mobile browsers stop auto-zooming on focus; `interactive-widget=resizes-content` viewport; pinch zoom deliberately preserved. |
| 1.13.0 | 2026-09-16 | Claude | FR-CALL-006 / DEC-057 / TC-CALL-020..024: admin-adjustable `call.max_participants` (2–50, default 8) applied as a creation-time snapshot on room calls and meeting links; direct rooms stay at 2; active calls and existing links keep their snapshot. Supersedes the fixed 8 in FR-CALL-001/FR-MEET-001. |
| 1.12.0 | 2026-09-16 | Claude | FR-ROOM-012 / DEC-056 / API-020 / EVT-003 / TC-ROOM-070..082 / TC-CORE-060: secret rooms with 1–30 day expiry, separate `secret:` dm_key namespace, deadline-time denial (`410 ROOM_EXPIRED`) ahead of the `ExpireSecretRooms` sweeper, presigned-URL capping, FK-cascade hard delete and client cache eviction. Expiry outranks admin role and the 30-day restore window. |
| 1.11.0 | 2026-09-16 | Codex | TASK-WEB/CORE/QA-045, FR-CALL-007/008, DEC-059: camera opt-in, participant/screen focus, concurrent sharing, fullscreen control and louder adjustable playback. |
| 1.6.1 | 2026-09-11 | Codex | FR-ADM-001, FR-AUTH-005, TC-ADM-079: declare password_hash as the authentication password column so Laravel admin-login rehash does not update the nonexistent password column. Reproduced during production validation. |
| 1.10.0 | 2026-09-11 | Codex | TASK-BE/WEB/CORE/QA-044 / FR-KAN-006 / DEC-055: multiple ticket images, exclusive attachment ownership, versioned edits and Markdown toolbar/preview. Validation in docs/reviews/2026-09-11/kanban-images. |
| 1.9.0 | 2026-09-11 | Codex | TASK-BE/WEB/CORE/QA-043 / FR-MEET-001..005 / DEC-054: deployed public meeting links, verified member names, named guests, shared media controls, expiry and creator revocation; production forced-TURN tests and private-call regression verified. |
| 1.8.0 | 2026-09-11 | Codex | TASK-BE/WEB/CORE/INF/QA-042 / FR-CALL-001..005 / DEC-052,053: deployed room calls; media.gamecoms.net certificate and renewal verified, forced TURN TLS audio/video and production browser regression passed. Physical-device validation remains open in OQ-018. |
| 1.7.0 | 2026-09-11 | Codex | TASK-BE/WEB/ADM/QA-041, FR-KAN-001..005, DEC-051, API-140..148, EVT-064, TC-KAN-001..009: workspace Kanban, editable lanes, shared tickets, comments/history and assignee deadline reminders. |
| 1.6.2 | 2026-09-11 | Codex | FR-NOTI-007, FR-READ-003, DEC-050, EVT-063, TC-NOTI-025..028/TC-READ-013/TC-WEB-043: browser sound, tab unread count, first-login mobile room visibility and room fetch recovery. |
| 1.6.0 | 2026-09-11 | Codex | TASK-ADM-015, FR-ADM-007..014, DEC-049; admin overview/theme, rooms/messages/notes/media/session/device/operations/AI review resources, full runtime settings and API feature directory. Fix unread after delayed image sizing (FR-READ-001, TC-WEB-041), audit export, membership management and Horizon guard. TC-ADM-070..079. |
| 1.5.1 | 2026-09-11 | Codex | FR-MEDIA-001/004, TC-MEDIA-021: install GD with PNG/JPEG/GIF/WebP support in dev and production images. Enforce codec encode/decode during image build; fixes image processing failure caused by missing imagecreatefromstring. TC-MEDIA-022 converts palette GIF/PNG thumbnails to true-color before WebP encoding without altering originals. |
| 1.5.0 | 2026-09-11 | Codex | TASK-BE/CORE/WEB-040, DEC-048: workspace directory, room Notes, shared Pins/jumps, persisted replies with media, Markdown/viewers, named typing, explicit-mention group AI and compact chat. Fix Conversations rail navigation. API-130..138 and EVT-060..062. |
| 1.4.16 | 2026-09-11 | Codex | **Web visual refresh (TASK-WEB-002/006/018)**: adapt the sibling banana-chat design: forest-green navigation, cream sidebar, yellow accents, avatars, login/welcome screens and responsive drawers. Preserve existing API, realtime, outbox, read receipts, search, media and session logic. Browser regression evidence in docs/reviews/2026-09-11/ui-redesign. No specified behavior changes. |
| 1.4.15 | 2026-09-11 | Codex | **Review fixes (FR-AUTH-003, FR-OFF-001/002, FR-MSG-003/009, FR-RT-001/002, FR-READ-001/003, FR-MEDIA-001, FR-SRCH-001; DEC-047)**: isolate session caches and in-flight responses; merge history with realtime; persistent web outbox with stable retry IDs/FIFO; room catch-up and mobile events; preserve scroll/search anchor and throttle viewport receipts; shared single/multipart uploader; fix workspace badges; TC-MEDIA-012 ensures realtime payload includes attachments, mentions and reply just like REST (single-array loadMissing). Regression tests TC-AUTH-013, TC-CORE-013/014/021/023/026/030/032, TC-MEDIA-010, TC-READ-001/013. Force PHPUnit test database/cache/storage settings after a dev database reset incident; incident and validation evidence in docs/reviews/2026-09-11/FIXES.md. |
| 1.4.14 | 2026-09-09 | Claude (PH1 infra) | **Fix edge→MinIO routing จริง (DEC-046)**: prod.conf — (1) แก้ bug `proxy_pass http://$var/` (variable+URI part = forward URI ตามตัวอักษร ทุก request ตกถึง MinIO เป็น `/`) ด้วย rewrite+break; (2) เพิ่ม location `/orgchat/` forward URI verbatim ให้ SigV4/presigned ผ่าน (endpoint = host root ไม่ใช่ `/storage` เพราะ SDK sign path ของ endpoint ด้วย) พร้อม `proxy_http_version 1.1` + `Connection ""`; (3) `/storage/` เหลือสำหรับ unsigned public-file pattern; อัปเดต README/`.env.example` คำแนะนำ AWS_ENDPOINT — เจอตอน deploy prod (chat.gamecoms.net): PutObject 400 at '/' + ListObjects SignatureDoesNotMatch; verify: signed put/get/list ผ่าน edge ด้วย endpoint https://host + health storage ok |
| 1.4.14b | 2026-09-09 | Claude (PH1 infra) | **Playwright verify prod → fix admin panel**: `livewire` เพิ่มใน fpm location regex (prod.conf) — ก่อนหน้า `/livewire/livewire.min.js` ตก SPA fallback ได้ `index.html` (MIME text/html) → Filament admin ใช้ไม่ได้หลัง login; SPA ผ่านครบ (login → room list → wss เชื่อม 101) | พบจาก Playwright บน https://chat.gamecoms.net | 2026-09-09 |
| 1.4.13 | 2026-09-09 | Claude (PH1 infra) | **Compose ครบสาม environment (dev/staging/prod) + `infra/.env.example` (DEC-045)**: เพิ่ม `infra/docker-compose.staging.yml` — overlay บน prod (ใช้คู่ `-f prod -f staging`) mirror ทุกอย่าง ต่างเฉพาะ project/volumes แยก, edge `${HTTP_PORT:-8081}`, MinIO console 9201, bind `apps/api/.env.staging` ผ่าน `!override` (กัน .env ของ dev รั่วเข้า staging), `APP_NAME "(Staging)"`; เพิ่ม `infra/.env.example` document ทุกตัวแปร compose-interpolated (HTTP_PORT, VITE_*, REVERB_APP_KEY/SECRET, POSTGRES_*, MINIO_*, AWS_ENDPOINT, HORIZON_AI_PROCESSES) พร้อม default ของ prod/staging; Makefile เพิ่ม `up/down/logs-prod` + `up/down/logs-staging` (ส่ง `--env-file infra/.env` อัตโนมัติเมื่อมีไฟล์); `.gitignore` คลุม `infra/.env` + `apps/api/.env.staging`; verify จริงบน docker: `compose config` merge ถูกทุกจุด (project name 8081/9201, bind `.env.staging` ไฟล์เดียวต่อ service, env merge per-key ครบ) + ยก stack จริงผ่าน overlay → `GET :8081/setup` 200 + `/api/v1/setup/status` ตอบ requirements ครบ + `/api/v1/health` เป็น pre-install state (redis/queue ยังไม่ชี้) ตามที่คาดก่อนรัน wizard |
| 1.4.12 | 2026-09-09 | Claude (PH1 infra) | **Prod docker compose + edge (TASK-INF-002/003, DEC-044)**: `infra/docker-compose.prod.yml` — nginx edge ตัวเดียวหน้าบ้าน (SPA baked + `/api /admin /horizon /setup` → php-fpm + `/app/*` → Reverb ws + `/storage/` → MinIO) + api (`Dockerfile.prod`: php-fpm, opcache validate_timestamps=0, clear_env=no, composer --no-dev) + worker (Horizon, `HORIZON_AI_PROCESSES`) + scheduler + reverb + postgres/redis/minio(+init)/clamav — ไม่ publish port ของ stateful ออกนอก network, restart unless-stopped, log rotation 10m×3, healthcheck ทุก service; `api-assets` one-shot แชร์ `public/` (Filament css/js) ให้ nginx เป็น volume; `.env` ของ app ใช้ bind mount ร่วมทุก service ให้ installer (DEC-043) เขียนครั้งเดียวเห็นทุก container (compose env ยังชนะด้วย EGPCS — topology pins แยกจากค่าที่ installer จัดการ); nginx `prod.conf` ตาม TASK-INF-003: `client_max_body_size 250m`, gzip, security headers, `limit_req` zone 300r/m burst 150, upgrade+75s timeouts, SSE-safe `fastcgi_buffering off`; edge image build SPA ผ่าน build args `VITE_*` — **bugfix 2 จุดที่เจอตอน verify prod จริง** (phpunit ปกป้อง APP_KEY/DB_CONNECTION มาตลอด): (1) `SetupState::applyPreInstallDefaults` — boot ก่อนติดตั้งไม่มี APP_KEY → `EncryptCookies` 500 ทุก web route รวม `/setup` + limiter ของ wizard ยิง redis ที่ยังไม่ config → ให้ key ชั่วคราว + cache/session เป็น file (TC-SETUP-008); (2) install reload config แต่ไม่สลับ `database.default` → migrate ไปชน sqlite → เพิ่ม `'database.default' => 'pgsql'`; nginx ใช้ Docker DNS resolver + `$variable` upstream (container recreate แล้ว IP เปลี่ยนไม่เป็น 502); `.dockerignore` ตัด `bootstrap/cache/*.php` (packages.php ฝั่ง dev มี provider ที่ image `--no-dev` ไม่มี เช่น Pail); edge build ใช้ `node --run` (pnpm auto-install full workspace ดึง better-sqlite3 ที่ alpine build ไม่ได้); clamav `platform: linux/amd64` (image มีแค่ amd64); — verify จริงบน docker: build ผ่าน + boot ครบ 11 services + `http://localhost/setup` 200 + probe DB/Redis ผ่าน nginx→fpm + install สำเร็จ (migrate + admin + workspace + wizard ล็อกตัวเอง 403) + recovery ผ่าน `SETUP_COMPLETED=false` + restart worker/scheduler/reverb แล้ว `/api/v1/health` healthy ครบ 5 checks (storage s3→minio, queue horizon lag=0) + login ได้ token + ws upgrade `/app/banana-chat` 101 + Filament css ผ่าน api-public volume + `/storage/` ถึง MinIO (403 list = auth ทำงาน) |
| 1.4.11 | 2026-09-08 | Claude (CI fix) | **bugfix /health reverb probe (TASK-BE-011)**: เดิมอ่าน `reverb.servers.reverb.port` (env `REVERB_SERVER_PORT` default 8080) เป็นหลัก — ผิดเมื่อ broadcaster ใช้ `REVERB_PORT` อื่น (deploy จริง 8088; `?:` ไม่ตกไป fallback เพราะ 8080 truthy) → /health ตอบ degraded ทั้งที่ broadcast ใช้ได้ (CI เจอเพราะไม่มีอะไรฟัง 8080; local รอดเพราะ docker map อื่นฟัง 8080) — สลับ precedence: อ่าน `broadcasting.connections.reverb.options` (REVERB_HOST/REVERB_PORT ที่ app ยิงจริง) ก่อน แล้วค่อย fallback ไป server listen port + HealthTest เพิ่ม debug dump checks เมื่อไม่ 200 |
| 1.4.10 | 2026-09-08 | Claude (CI fix) | **แก้ CI แดง 2 งาน (§12.8)**: (1) `api` job ล้ม 61 tests ด้วย `BroadcastException` — phpunit ใช้ `BROADCAST_CONNECTION=reverb` + queue sync จึง broadcast ยิง HTTP จริงไป `127.0.0.1:8088` แต่ runner ไม่มี Reverb → เพิ่ม step `artisan reverb:start --port=8088` + poll port ก่อนรัน pest (verify แล้วบน host: port ขึ้นใน 1s); (2) `web`/audit job ตายทันที "Multiple versions of pnpm specified" — `pnpm/action-setup@v4` ใส่ `version: 12` ซ้ำกับ `packageManager` ใน package.json → ตัด input ออก (ci.yml + security.yml) |
| 1.4.9 | 2026-09-08 | Claude (setup wizard) | **First-run setup wizard (DEC-043, FR-SETUP-001..006, API-120..123, TC-SETUP-001..007)**: WordPress-style ตัวติดตั้ง — `RequireSetupCompleted` middleware (prepend ทั้ง app): ก่อนติดตั้ง หน้าเว็บ redirect `/setup`, API 503 `SETUP_REQUIRED` (ยกเว้น setup/health/up); `/setup` = blade wizard 5 ขั้น (requirements → PostgreSQL → Redis+SMTP → admin+workspace+ห้องแรก → ติดตั้ง) ไม่มี build step, ปุ่มถัดไปล็อกจน probe ผ่าน; probe = raw PDO `SELECT version()` + RESP PING raw socket (error strip รหัสผ่าน); `POST /setup/install` ผ่าน probe ก่อน → เขียน `.env` merge (APP_KEY/REVERB_APP_KEY สุ่ม, รหัสว่าง → `null`) → reload config + `migrate --force` → สร้าง system admin + workspace (owner) + ห้องแรก (`room_created`) + audit `setup.completed` → marker ล็อก wizard (403 `SETUP_ALREADY_COMPLETED`); named limiter `setup` 10/min / `setup-install` 3/min (numeric throttle ซ้อนกันแชร์ cache key — เจอจริงตอน TC-SETUP-007); สถานะ: Pest 302 passed/2 skipped (TC-SETUP-001..007 ใหม่) |
| 1.4.8 | 2026-09-07 | Claude (PH4 build) | **ปิด DEC ที่เลื่อนทั้ง 3 ตัว (DEC-034/040/041)**: **DEC-034 (ffmpeg full profile)** — `Ffmpeg` domain service (config `services.ffmpeg.*` FFMPEG_PATH/FFPROBE_PATH) + `ProcessAttachment::processVideo`: มี ffmpeg → ffprobe duration/dimensions + poster frame 1s เข้า GD webp thumb pipeline เดิม (thumb_sm/thumb_md, EXIF-free); ไม่มี (host dev) → lite path เดิม; apk ffmpeg ใน Docker image; TC-MEDIA-036..038 (fake ffmpeg/ffprobe scripts); **DEC-040 (usage rollup)** — ตาราง `ai_usage_monthly` (PK expression index เหมือน daily) + job `RollupAiUsage` 00:10 ทุกวัน: upsert ทุก (user, ws, month) idempotent + ตรวจ `workspaces.settings.ai_monthly_token_budget` (FR-AI-010): ≥80% → audit `ai.token_budget_warning`, ≥100% → audit `ai.token_budget_exceeded` + Log::warning (dedup 1 แถว/ws/เดือน; อ่าน live จาก daily ไม่รอ rollup) — TC-AI-122..124; **หน้า admin "AI Usage" (FR-AI-014/TC-ADM-066)** — Filament page `/admin/ai-usage`: month picker, การ์ด messages/tokens in/out/memory/failed + ต้นทุนประมาณการ (default provider price_per_1k), ตารางต่อ ws, top-20 users, สุขภาพ model (error rate + first-token p50/p95) — อ่านจาก `ai_usage_daily` ตรง ๆ ตาม TC-ADM-066; **DEC-041 (MarkdownFull)** — `parseMarkdown`/`parseInline` ใน chat-core (typed block/inline AST, React escape ทุก string → XSS-safe by construction; link เฉพาะ http(s) — javascript:/data: เป็น text; รองรับ heading/list/table/code fence พร้อมชื่อภาษา/blockquote/hr + unclosed fence สำหรับ streaming) — web `Markdown.tsx` (code copy ปุ่ม, link rel noopener noreferrer) + mobile `src/ai/Markdown.tsx` (RN Text nesting, ตาราง monospace) — TC-CORE-047 suite 8 tests ใน chat-core — สถานะ: Pest 291 passed/2 skipped, chat-core 65, mobile 39, web tsc ผ่าน |
| 1.4.7 | 2026-09-07 | Claude (PH4 build) | **Load test + Reverb scale (TASK-INF-012/INF-013/BE-026; NFR-PERF-001/002, FR-MSG-001)**: **k6 suite** (`infra/k6/chat-load.js`) — 3 scenarios: steady (VUs สลับ send API-040/read API-041 pacing ~≤160 req/min/user ใต้ limiter 300/min), race (50 concurrent send ตาม AC FR-MSG-001), audit (teardown อ่าน 100 แถวล่าสุด ตรวจ marker ประจำ run — ต้องได้ 50 แถว seq ไม่ซ้ำไม่ข้าม); thresholds: write p95<300ms, read p95<200ms, seq_anomalies==0, http_req_failed<1%, checks>99% — **ผลจริงบน docker stack: write p95 145.76ms, read p95 85.52ms, seq_anomalies 0, 0% failed, checks 100%**; สำคัญ: race marker ต้อง mint ใน `setup()` (k6 init context รันต่อ VU — ค่า module-level ไม่แชร์) และ race เริ่ม DURATION+45s ให้ steady ramp-down จบก่อน (ไม่งั้น steady เขียนทับหน้าต่าง audit); token ทุก user login ใน setup ครั้งเดียว (FR-AUTH-006 limiter 5/min/IP); **make load-test** (k6 docker, TARGET=host.docker.internal) + **nightly workflow** `.github/workflows/load-test.yml` (cron 01:23 ICT + workflow_dispatch, migrate+seed, `PHP_CLI_SERVER_WORKERS=16 php artisan serve`, probe login แทน /health เพราะ job ไม่มี reverb); **Reverb scale (INF-013/BE-026)**: `reverb.servers.reverb.scaling {enabled, channel}` อ่านจาก `REVERB_SCALING_ENABLED/REVERB_SCALING_CHANNEL` — ทุก instance subscribe Redis pub/sub `reverb-scale` (ยืนยัน `PUBSUB NUMSUB` = 2), compose `reverb-2` (profile `scale`, :8089) + `make up-scale`, nginx upstream `infra/nginx/reverb-upstream.conf` (ip_hash 2 nodes); **ข้อแก้ที่เจอตอน verify**: (1) `php artisan serve` ตัด env ทุกตัวที่ไม่อยู่ใน ServeCommand passthrough → container API ใช้ `php -S` ตรง + framework router script, (2) PHP default `variables_order=GPCS` ซ่อน process env → compose environment แพ้ให้ bind-mounted .env (ครั้งนั้น API ชน cloud DB จริง) → ini `EGPCS` ใน Dockerfile, (3) HealthController probe reverb ผิด key (`reverb.host` ไม่มีใน reverb.php) → อ่าน `servers.reverb.hostname/port` + fallback broadcasting options; DB_SSLMODE=disable ทุก service (กัน host .env Neon SSL หลุดเข้า container) — สถานะ: Pest 284 passed, k6 thresholds เขียวทั้งหมด |
| 1.0.0-draft | 2026-09-06 | Tony + Claude | Initial full spec |
| 1.4.6 | 2026-09-07 | Claude (PH4 build) | **AI extras (TASK-BE-037/WEB-024; FR-AI-009/015/020)**: **Backend** — API-114 `POST /ai/messages/{id}/regenerate` (assistant เก่า → superseded คง content ไว้ดูสลับ, แถวใหม่ parent เดิม, 202, TC-AI-076/077), API-115 `PATCH /ai/messages/{id}` edit-resend (ตัดทุก live msg หลัง user msg เป็น superseded + generate ใหม่, "latest user" ตรวจเฉพาะ role=user หลังจากมัน TC-AI-078/079/080), FR-AI-015 `POST /ai/messages/{id}/share` (ส่งคำตอบเข้าห้องที่เป็น member ผ่าน MessageWriter, metadata.source={type:ai}, ยาวเกิน message.max_length → clamp + แนบ .md attachment, TC-AI-101..103), API-116 `GET /ai/search?q` (title+content ILIKE trgm, จำกัด user_id และข้าม deleted, q<2 → 422, TC-AI-119..121) + `generationGuard` กลาง (quota/breaker/in-flight/concurrency); **DEC-042**: `AiBroadcast::message` เพิ่ม `superseded_at` additive เพื่อ "1/2" toggle (TC-AI-030 เพิ่ม — API-106 hide/show include_superseded); **Web** — AiChatPane: ↻ สร้างใหม่ + ✎ แก้ไขและส่งใหม่ (ล่าสุดเท่านั้น), version switcher ◀ 1/2 ▶ ต่อกลุ่มคำตอบ + toggle แสดงเวอร์ชันเก่า, 📤 ส่งไปห้อง (AiShareDialog เลือกห้องที่เป็น member); sidebar ค้นหาบทสนทนา AI debounce 300ms (API-116) กดกระโดดเข้า conversation; แก้ ordering bug API-106 (หน้า return desc — ตอนนี้ store reverse เป็น ascending ก่อน render); packages — `aiRegenerate/aiEditMessage/aiShare/aiSearch` + types AiRegenerateResponse/AiShareResponse/AiSearchResult; **สถานะ**: API Pest 284 passed (12 tests ใหม่ใน AiExtrasTest), mobile Jest 39, web tsc+build ผ่าน |
| 1.4.5 | 2026-09-07 | Claude (PH4 build) | **ค้นหา + Notification center (TASK-BE-022/BE-027/WEB-017/WEB-018/MOB-014; FR-SRCH-001/002, FR-NOTI-006)**: **Backend** — `SearchController` API-080 `/search/messages` (FTS `simple` + pg_trgm ILIKE คู่ขนาน, DEC-010) และ API-081 `/search/files` (ค้น `original_name`, เฉพาะ status=ready, ข้อความ/ห้องที่ลบไม่ขึ้น TC-SRCH-003/011) keyset cursor `created_at|id`; highlight escape HTML ก่อนแล้วค่อย `<mark>` (TC-SRCH-005); migration ใหม่ pg_trgm GIN บน `messages.body`+`attachments.original_name` และตาราง `in_app_notifications` (ulid, user/workspace/type/room/actor/data jsonb/read_at); creators ต่อที่ NotifyMessage (mention), RoomController::addMembers (added_to_room), TokenService::revokeSession (session_revoked — reason=logout ไม่สร้าง) + API-073 feed `GET /me/notifications` + `POST /me/notifications/read` (ids หรือทั้งหมด); **API-041** เติม `around_seq` ที่ขาดหาย (25 ก่อนแบบรวม anchor + 25 หลัง, TC-MSG-021 — test เพิ่ม); **Web** — หน้า `/search` (tab ข้อความ/ไฟล์, filter ห้อง+kind, jump-to-result ผ่าน `?around_seq=` แล้ว scroll+แท็ก data-seq), NotificationBell dropdown (mark all read, กดแถว → ห้อง+around_seq), แผง Media&Files ในห้อง (API-081 `room_id`), Ctrl/Cmd+K → search + aria-label/role/Escape (WEB-018); **Mobile** — `/search` screen (debounce 350ms, kind chips, jump `?around_seq=`), helper `search-utils` (stripMarks/isSearchable/parseAroundSeq) พร้อม Jest; **สถานะ**: API Pest 272 passed (17 tests ใหม่), mobile Jest 39, web tsc+build ผ่าน |
| 1.1.0-draft | 2026-09-06 | Tony + Claude | เพิ่ม AI Assistant (OpenAI-compatible): §5.14 FR-AI-001..020, ตาราง `ai_providers/ai_conversations/ai_messages/ai_user_memories/ai_usage_daily`, API-100..119, EVT-050..057, error codes AI_*, NFR-PERF-009/010, NFR-SEC-016..018, NFR-OPS-011, TC-AI-001..121 + client/admin TCs, TASK-BE-030..038, ADM-012..014, CORE-009..010, WEB-020..024, MOB-015..017, INF-014, QA-008, DEC-015..021, OQ-012..017, NG8/NG9 แก้ไข, G6, §6.4 |
| 1.1.1 | 2026-09-07 | Claude (PH1 build) | **สร้าง PH1 MVP จริงจาก spec นี้** (repo `banana-chat-glm`): auth + rotation/reuse-detection, workspace isolation, DM/group rooms, messages (seq + idempotent + keyset pagination), realtime ผ่าน Reverb + read receipts + unread badges, Filament admin (users/workspaces/audit/settings), demo seed, web client (React 19) + `packages/shared/api-client/chat-core`, infra docker + Makefile, `openapi.yaml` minimal, CI workflow + `make ci-local`, E2E smoke 2 browsers (`make e2e`) — สถานะ: Pest 115 passed/1 skipped, vitest 23 passed, tsc/build/e2e เขียว; ความเบี่ยงเบนของการ implement บันทึกที่ DEC-022..033 |
| 1.2.0 | 2026-09-07 | Claude (PH2 build) | **Media upload + attachments (FR-MEDIA-001/004, FR-MSG-002)**: API-060/061/062 presigned upload flow (PUT 15 นาที, HEAD size±0 + finfo sniff 8KB, idempotent complete), `ProcessAttachment` job (webp thumb_sm/thumb_md + width/height ผ่าน GD) + EVT-030 `attachment.ready/failed`, ส่งข้อความ `attachment_ids[]` (claim ใต้ room lock + ตรวจ owner/ws/status/reuse + type derivation image/video/file), serializer presigned GET 1 ชม. + SVG ไม่ inline, preview 📷/🎬/📎 ใน room list และ room.activity, web composer 📎 + staging + optimistic image/file/video rendering, `make flush-limiters` + e2e step อัปโหลด/ส่งรูป 2 browsers; cloud verify บน DO Spaces จริง (CORS ตาม DEC-038) — สถานะ: Pest 132 passed/1 skipped, vitest 23, tsc/build/e2e เขียว; เบี่ยงเบนที่ DEC-034..038 |
| 1.2.1 | 2026-09-07 | Claude (PH2 build) | **Message edit + soft delete (FR-MSG-005/006)**: API-042 `PATCH /messages/{id}` (edit window ตาม `message.edit_window_minutes`, superseded chain, EVT-011 `message.updated`), API-043 `DELETE` (soft delete + placeholder body, EVT-012 `message.deleted`), web edit mode + ⋯ menu — commit `e138505` |
| 1.2.2 | 2026-09-07 | Claude (PH2 build) | **@mentions (FR-MSG-008, API-044)**: mention render + notification rows, `GET /me/mentions` cursor pagination, composer @autocomplete — commit `c78e852` |
| 1.2.3 | 2026-09-07 | Claude (PH2 build) | **Push notifications (FR-NOTI-001..005)**: devices + FCM legacy API sender (stub-mode สำหรับ dev/test, UNREGISTERED → 5-strike disable), `NotifyMessage` job idempotent ผ่าน Redis SADD, `PushDecisionService` (muted/thread/snooze/mention-only), API-070/071/072 + focus (`devices.focused_room_id`), TC-NOTI-001..024 (19+5 tests) — commit `2365448`; Pest 173 |
| 1.2.4 | 2026-09-07 | Claude (PH2 build) | **CI build pipeline (INF-014)**: GitHub Actions job สร้าง Docker image `apps/api` (buildx + GHA cache, push:false) เพิ่มบน ci.yml ที่มี api (Pest+Pint) + web (vitest+tsc+build) — commit `b7f53f4` |
| 1.3.0 | 2026-09-07 | Claude (PH2 build) | **AI Assistant (FR-AI-001..008/010/011/012/019, §5.14)**: backend — ตาราง ai_* ตาม §4.2 (rebuild จาก PH1 placeholder), `AiGate` (AI_DISABLED/PROVIDER_NOT_CONFIGURED/WORKSPACE_NOT_ALLOWED/CONSENT_REQUIRED), `OpenAiCompatibleProvider` (SSE stream + retry backoff + SSRF guard + AI_CONTEXT_OVERFLOW mapping, FR-AI-019), `GenerateAiReply` (Redis buffer `ai:gen:{id}` + EVT-050..056 + cancel per-delta + usage/token-ratio EMA + ai_completed push พร้อม focus suppression API-118), `ExtractMemories` (Thai prompt + trgm 0.85 dedupe + cap eviction), `CompactConversation` + `GenerateTitle`, API-100..113/117/118 (send 202/200 replay, quota 429, in-flight 409, message-too-long 422, partial stream reads, cancel, focus, memories CRUD), Filament `AiProviderResource` (write-only encrypted key, test connection, load models — TC-ADM-057/058/061), purge schedule 03:15; web — `/ai` page (conversation list + streaming chat + cancel + consent dialog FR-AI-007 + memories panel + focus ping), sidebar entry ซ่อนเมื่อปิด; packages — AI wire types + api-client endpoints + `createAiStreamStore` (index-ordered deltas, gap→resync API-117, TC-CORE-041..046) — สถานะ: Pest 211 passed/1 skipped (800 assertions), vitest 33, tsc/build เขียว; เบี่ยงเบนที่ DEC-039..041 — commits `a0f1b52` + AI web slice |
| 1.3.1 | 2026-09-07 | Claude (PH2 build) | **AI test fixtures (TASK-QA-008)**: `tests/Fixtures/Ai/` — SSE stream fixtures (basic/CRLF+ping/error-mid-stream/truncated-no-DONE/usage-before-finish), provider HTTP error fixtures (401/429/400-context-length/400-stream-options/503) ใช้ใน Pest 17 tests; prompt snapshot 4 ไฟล์ (reply-context, reply-request, extract-memories-request — TC-AI-060 pin ข้อห้ามข้อมูลอ่อนไหว, generate-title-request, compact-conversation-request) รีเฟรชด้วย `UPDATE_SNAPSHOTS=1`; `tokens.json` + `php artisan ai:tokens-fixtures` บันทึกค่า token จริงจาก provider (TC-AI-037 ±15% — skip จนกว่าจะ record); `Http::preventStrayRequests()` ใน TestCase ทุก suite (CI กัน egress) — สถานะ: Pest 228 passed/2 skipped (851 assertions) |
| 1.3.2 | 2026-09-07 | Claude (PH2 build) | **Ops hardening (TASK-INF-014, NFR-OPS-011)**: Horizon แทน queue:work (supervisors default/media/push/retention + **ai 660s/tries 2**, `REDIS_QUEUE_RETRY_AFTER=730` กัน retry ซ้อน job ยาว, dashboard `/horizon` gate system_admin Active เช่นเดียวกับ Filament); circuit breaker `AiCircuitBreaker` (20 provider failures ลูกหนู → open 60s → send ตอบ `503 AI_PROVIDER_ERROR` พร้อม retry_after_seconds, success รีเซ็ต counter, CONTEXT_OVERFLOW/CANCEL ไม่นับ); alert rules `ai:check-alerts` ทุก 5 นาที (error-rate >10%/5min min 10 attempts, first-token p95 >15s ผ่าน percentile_cont); `infra/mock-ai` OpenAI-compatible server (stream/non-stream + knobs delay/delta/error_1in/429/overflow/trunc) + nginx egress allowlist sidecar + `infra/README.md` — สถานะ: Pest 235 passed/2 skipped (881 assertions) |
| 1.3.3 | 2026-09-07 | Claude (PH2 build) | **Security review (TASK-QA-007)**: `docs/security-review.md` — checklist NFR-SEC-001..018 (สถานะ/ตำแหน่ง code/วิธี verify + pre-release manual pass); `.github/workflows/security.yml` รายสัปดาห์ — dependency audit `composer audit --audit-level=high` + `pnpm audit --audit-level=high` (NFR-SEC-011) + OWASP ZAP baseline ยิง API จริงบน CI (rules `.zap/rules.tsv`, gate 0 high/critical); `SecurityHeaders` middleware (NFR-SEC-008 — nosniff/X-Frame-Options DENY/Referrer-Policy/Permissions-Policy ทุก API+admin response); แก้ TC-NOTI-009 time-flaky ด้วย `travelTo` ตาม §12.1 — สถานะ: Pest 237 passed/2 skipped (894 assertions) |
| 1.4.0 | 2026-09-07 | Claude (PH3 build) | **App-version gate (TASK-BE-025)**: `RequireMinimumAppVersion` middleware — `X-App-Version` ต่ำกว่า `app.min_supported_version` (app_setting, ว่าง=ปิด) → `426 APP_UPDATE_REQUIRED` + min_supported_version detail เทียบแบบ semantic segments — commit `2cf5fdd`; **ClamAV virus scan (TASK-BE-023 + INF-010, FR-MEDIA-006)**: คอลัมน์ `attachments.scan_result` (clean/infected/skipped), `ClamAvScanner` พูด clamd INSTREAM แบบ stream (chunk 64KB ไม่กิน memory), `ProcessAttachment` scan เฉพาะ kind=file — พบมัลแวร์ → status=failed + ลบ object + audit `media.malware_detected` + EVT-030 attachment.failed ถึง uploader; clamd ล่ม → ready + scan_result=skipped + alert `media.clamav_scan_skipped` (TC-MEDIA-034); compose `clamav` container (127.0.0.1:3310, sig DB volume, healthcheck) + CLAMAV_* env; mock clamd (`tests/Support/mock-clamd.php`) สำหรับ TC-MEDIA-033..035 — สถานะ: Pest 244 passed/2 skipped (917 assertions) |
| 1.4.1 | 2026-09-07 | Claude (PH3 build) | **Multipart upload >50MB (TASK-BE-024, FR-MEDIA-001)**: ดิสก์ s3 + `size_bytes` เกิน `upload.multipart_threshold_bytes` (50MB default) → `POST /uploads` คืน `multipart: {upload_id, part_size, part_urls[]}` (presigned UploadPart 15 นาที) แทน put_url; complete รับ `parts: [{part_number, etag}]` ประกอบ server-side แล้วเดิน HEAD+sniff เหมือนเดิม — ดิสก์อื่น (local dev) fallback single PUT ถึง 200MB ตาม v1; คอลัมน์ `attachments.multipart_upload_id/multipart_part_bytes`; `S3Multipart` (create/presign/complete/abort, 5MB part floor, 10k part cap); **TC-MEDIA-011** `PurgeExpiredUploads` รายชั่วโมงลบ pending หมดอายุ + object + abort multipart session — สถานะ: Pest 249 passed/2 skipped (933 assertions) |

| 1.4.2 | 2026-09-07 | Claude (PH3 build) | **2FA TOTP สำหรับ admin (TASK-ADM-011, NFR-SEC-012)**: คอลัมน์ `users.totp_secret` (encrypted cast + hidden) + `totp_enabled_at`; `TotpService` (pragmarx/google2fa ^8 — generate/otpauth URI/verifyKey window 1/enroll/disable + audit `admin.2fa_enabled`/`admin.2fa_disabled`); Filament Login เพิ่มช่อง "รหัส 2FA" — ตรวจ TOTP **หลัง** password ตรงเท่านั้น (กัน enrollment oracle); หน้า `TwoFactor` ใน panel สำหรับ enroll (แสดง secret + otpauth:// link + ยืนยัน code จริง) และปิดใช้งาน — สถานะ: Pest 254 passed/2 skipped (956 assertions) |

| 1.4.3 | 2026-09-07 | Claude (PH3 build) | **Offline cache + outbox ใน chat-core (TASK-CORE-007, TASK-CORE-010, TASK-WEB-016; FR-OFF-001/002)**: `CacheAdapter` interface (save/load rooms+messages+outbox ต่อ user+workspace, LRU newest-N/ห้อง, `SchemaVersionGuard` — version mismatch → wipe) + `MemoryCacheAdapter` + **contract test suite** (`runCacheAdapterContractTests`/`runAiCacheAdapterContractTests` รันซ้ำได้ทุก implementation — Memory/Dexie/SQLite); `AiCacheAdapter` (list + 100 msgs/conversation, clear เมื่อ logout — TC-CORE-050) + `MemoryAiCacheAdapter`; `Outbox` (enqueue status=pending ไม่มี seq เรียงท้ายตาม created_local_at; online → flush FIFO ต่อห้องใช้ client_message_id เดิม; 201 → onDelivered แทน optimistic; 4xx fail ทันที; 5xx/network retry 3 ครั้ง backoff 1s/2s/4s → failed + retry/remove  manual; persist ผ่าน adapter ทุก mutation — TC-CORE-025..032); `MessageStore.prependCount` แจ้งจำนวนแถวที่ prepend ให้ UI anchor scroll (TC-CORE-023); **web**: `DexieCacheAdapter`/`DexieAiCacheAdapter` (export `@banana-chat/chat-core/dexie` แยกทาง mobile), hydrate rooms/messages/AI list จาก IndexedDB ก่อน network, logout → `clearAll` — สถานะ: chat-core Vitest 57 passed (shared 3 + api-client 5), web tsc+build ผ่าน |
| 1.4.4 | 2026-09-07 | Claude (PH3 build) | **Mobile app (TASK-MOB-001..013/015..017; FR-MOB-001..010, FR-OFF-001..003, FR-NOTI-001..005 ฝั่ง client)**: `apps/mobile` Expo SDK 57 (expo-router, react 19.2.6, RN 0.87) — session `bootstrap`+SecureStore token (mirror กัน sync API, TC-MOB-040/041), logout wipes SQLite ทุกตาราง (TC-MOB-004), workspace switcher คง cache ต่าง workspace (TC-MOB-008); **SQLite cache** (`expo-sqlite` device / better-sqlite3 Jest driver ผ่าน interface เดียว — TC-MOB-002) schema v1 + `PRAGMA user_version` idempotent migration (TC-MOB-005), `SqliteCacheAdapter`(200/ห้อง)+`SqliteAiCacheAdapter`(100/conversation) รัน contract suite ชุดเดียวกับ web; **outbox sender** (upload ไฟล์จาก local path → sendMessage ใช้ cmid เดิม; 4xx non-retryable; ไฟล์หาย → failed พร้อมข้อความไทย — TC-MOB-009..014); **push** (register/clear API-070, foreground banner กดเมื่อเปิดห้องนั้นอยู่ TC-MOB-031, android channels, badge=total unread, deep link `orgchat://room/{ws}/{id}`/`/ai/{id}`); **426 gate** → dead-end `/force-update` (TC-MOB-042); **AI screens** (conversation list+chat มี streaming/cancel/retry/consent modal, resync on gap TC-MOB-052, memories + clear); **settings** (push toggle + DND/sound/preview API-072); i18n th/en จาก `@banana-chat/shared`; **สำคัญ**: `expo-env.d.ts` ไม่ reference `expo/types` เพราะ react-native-web augmentation ไป shadow style types ของ RN 0.87 (type alias) ทำให้ StyleSheet พังทั้งแอป; contract suite ย้ายออกจาก chat-core index → subpath `@banana-chat/chat-core/contract` (กัน vitest เข้า production graph) + vitest→jest shim; **QA-006**: `docs/mobile-qa.md` แยก automated vs device-manual — สถานะ: mobile Jest 36 passed (8 suites), tsc 0 errors, workspace tests ทั้งหมดเขียว (101 tests), web tsc+build ผ่าน |

> กติกา: ทุก PR ที่เปลี่ยน behavior/API/schema ต้องเพิ่มแถวที่นี่พร้อม FR/API/DEC ที่กระทบ และ bump version (patch = แก้คำ, minor = เพิ่ม FR, major = breaking API)

---

## 17. Open Questions & Risks

### 17.1 Open Questions
| ID | คำถาม | ใครตอบ | Blocking? |
|---|---|---|---|
| OQ-001 | จำนวน workspace/ผู้ใช้จริงในปีแรก และ concurrent สูงสุด (ตอนนี้สมมติ 2,000/500) | PO | ไม่ (กระทบ INF sizing) |
| OQ-002 | ต้องเก็บข้อความตลอดไป หรือมี retention กลาง (เช่น 2 ปี) ตามนโยบาย PDPA ขององค์กร | PO/Legal | ไม่ (ตั้งค่าได้) |
| OQ-003 | ต้องการ "note to self" (DM กับตัวเอง) ไหม | PO | ไม่ |
| OQ-004 | edit window 24 ชม. หรือไม่จำกัด | PO | ไม่ (config) |
| OQ-005 | ผู้ใช้เห็นประวัติแก้ไขของกันไหม (ตอนนี้ admin เท่านั้น) | PO | ไม่ |
| OQ-006 | iOS distribution: App Store (public listing แต่ login-only) vs Apple Business Manager (ต้องมี DUNS/ABM) — กระทบ timeline PH3 | PO/IT | **ใช่ สำหรับ PH3** |
| OQ-007 | จำกัดขนาดวิดีโอ 200MB พอไหม / ต้อง transcode | PO | ไม่ |
| OQ-008 | Workspace Admin ควรเห็น audit log ของ ws ตัวเองไหม (ตอนนี้ P1) | PO | ไม่ |
| OQ-009 | ต้องการ SSO (Azure AD/Google) ในอนาคตไหม → กระทบ `auth_provider` และ password flow | PO/IT | ไม่ |
| OQ-010 | Branding/ชื่อจริงของแอป, icon, สี — **icon/logo ส่วนเดียวปิดแล้ว (DEC-082, FR-ADM-015)**; ชื่อจริงกับสียังเปิดอยู่ | PO/Design | ก่อน PH3 (store assets) |
| OQ-011 | มีผู้ใช้ที่ต้องเข้าผ่าน mobile web อย่างเดียว (ไม่ลงแอป) ไหม → กระทบ responsive priority | PO | ไม่ |
| OQ-012 | Provider เริ่มต้นคือ Z.AI (GLM) ใช่ไหม และ plan มี rate limit ต่อนาที/concurrency เท่าไร — กระทบ `ai.max_concurrent_per_user` และจำนวน worker | PO/IT | **ใช่ สำหรับ PH2 AI** |
| OQ-013 | นโยบายข้อมูล: องค์กรยอมรับให้เนื้อหาบทสนทนา AI ออกไปยัง provider ภายนอกหรือไม่ (ตรวจ ToS: ไม่ใช้ train, retention ฝั่ง provider) — ถ้าไม่ยอมรับต้อง self-host LLM (DEC-021 รองรับ) | PO/Legal | **ใช่ สำหรับ PH2 AI** |
| OQ-014 | งบประมาณ AI ต่อเดือน และ limit ต่อคนต่อวัน (default 200 ข้อความ) | PO | ไม่ (config) |
| OQ-015 | Memory ควรแยกต่อ workspace ไหม (ตอนนี้ข้าม ws — DEC-016) และ SA ควรลบ memories ของผู้ใช้ได้ไหมนอกเหนือจาก purge user | PO/Legal | ไม่ |
| OQ-016 | `ai.admin_review_enabled` เป็น false โดย default ตาม DEC-020 ใช่ไหม (นโยบาย HR/Legal) | PO/Legal | ไม่ |
| OQ-018 | Infrastructure resolved: user supplied media.gamecoms.net → 165.22.63.119; trusted certificate, renewal dry-run and forced TURN TLS production tests passed (TC-CALL-011). Physical camera/microphone/speaker checks on supported user devices remain open; synthetic QA does not certify device compatibility. | IT / QA | No infrastructure blocker; device acceptance pending |
| OQ-017 | System prompt ระดับองค์กร (ชื่อองค์กร, ข้อห้าม, ภาษา) ใครเขียน/อนุมัติ | PO | ก่อน PH2 AI |
| OQ-019 | nginx `limit_req zone=edge_api` (300r/m burst=150) คีย์ด้วย `$binary_remote_addr` แต่ partner ของ FR-PCHAT ยิงมาจาก IP เดียว — จะ (ก) sizing ให้อยู่ใต้เพดานนั้น หรือ (ข) เพิ่ม location block ยกเว้น/แยก zone สำหรับ `/api/v1/partner/public-chat/` ที่คีย์ด้วย `X-PChat-Key` | Tony / INF | **ใช่ ก่อนเปิด `publicchat.enabled` ให้ลูกค้ารายแรก** |

### 17.2 Risks
| Risk | Impact | Mitigation |
|---|---|---|
| iOS push/dist ติดเรื่องบัญชี Apple/ABM | PH3 ล่าช้า | เปิด OQ-006 ตั้งแต่ PH1; เตรียม Apple Developer account ทันที |
| Reverb single instance ล่ม → realtime หาย | ผู้ใช้ไม่ได้ข้อความสด | catch-up sync (FR-RT-002) ทำให้ไม่หาย; PH4 multi-instance; health alert |
| ค้นหาภาษาไทยไม่แม่น | ผู้ใช้หาไม่เจอ | trgm + fallback; Meilisearch P2 |
| ไฟล์ใหญ่ทำ MinIO/disk เต็ม | ระบบล่ม | quota ต่อ ws, storage dashboard, alert 80%, retention |
| XSS ผ่านข้อความ/ไฟล์ | ยึด session | plain-text render, CSP, SVG เป็น file, sniff mime, ZAP baseline |
| AI-generated code หลุด spec | พฤติกรรมผิด/ช่องโหว่ | TC ID บังคับ, traceability table, human review, contract tests |
| Scope creep (reactions/threads/calls) | ล่าช้า | Non-goals + parking lot P2; PO approve DEC ก่อนเพิ่ม |
| ข้อมูลบทสนทนา AI ออกนอกองค์กร (ขัดกับ goal "ควบคุมข้อมูล 100%") | PDPA/ความเชื่อมั่น | consent ครั้งแรก, ไม่ส่งข้อมูลห้องแชทให้ AI, OQ-013, รองรับ self-host LLM, ไม่ log content |
| ค่าใช้จ่าย AI บานปลาย (คนใช้เยอะ/context ยาว) | งบเกิน | quota ต่อคน/วัน, ws budget, compaction ลด prompt, memory_model ถูกกว่า, dashboard + alert 80% |
| Provider ล่ม/ช้า/เปลี่ยน API | AI ใช้ไม่ได้ | circuit breaker, retry/backoff, error UX ชัด, สลับ provider จาก admin โดยไม่ deploy |
| AI ตอบผิด/hallucinate ในเรื่องงาน | ตัดสินใจผิด | disclaimer ในหน้า AI, system prompt ให้บอกเมื่อไม่แน่ใจ, v1 ไม่ให้ AI เข้าถึงข้อมูลห้องแชท |
| Memory เก็บข้อมูลอ่อนไหวโดยไม่ตั้งใจ | PDPA | ข้อห้ามใน extraction prompt + snapshot test, ผู้ใช้เห็น/ลบได้, cap 200, ไม่แชร์ข้าม user |
| Token estimate ต่ำกว่าจริง → overflow | request ล้มเหลว | margin 10%+2%, calibrate ratio, sync compaction + retry (FR-AI-005) |
| capability link ของ public chat ถูก forward/หลุด | คนนอกอ่าน-ตอบ conversation นั้นได้ | DEC-063: expiry, `no-referrer`/`no-store`/`access_log off` ทั้ง `/support/` และ `/api/v1/public-chat/`, code ไม่อยู่ใน query string หรือชื่อ channel, และ API-203 rotate-link เป็นทางแก้เมื่อรู้ว่าหลุด; ต้องเขียนเรื่องนี้ไว้เด่น ๆ ในเอกสาร integration ของลูกค้า |
| pipeline เขียนข้อความสองชุด (internal vs public chat) drift กัน | บั๊กที่ถูกแก้ฝั่งหนึ่งยังอยู่อีกฝั่ง | ต้นทุนที่ยอมรับของ DEC-064; เขียน method ให้โครงเหมือนกันโดยตั้งใจ, TC-PCHAT-010 ยืนยัน seq ไม่มีช่องว่าง, และตั้ง diff review เป็นงวด — ไม่มี guard อัตโนมัติ |
| `->whereNull('public_chat_room_id')` ถูกลบออกจาก internal attachment claim ในอนาคต | ไฟล์ของ visitor ถูก claim โดยข้อความภายใน | DEC-068: CHECK ที่ระดับ DB + การเทียบ `uploader_id === $actor->id` ซึ่ง NULL ไม่มีวันตรง (fail-closed ตามธรรมชาติ) + TC-PCHAT-021/022/043 เป็น security test ห้าม skip |

---

## Appendix A — Environment Variables (apps/api)
```
APP_URL, APP_KEY, APP_ENV, APP_DEBUG=false
DB_CONNECTION=pgsql, DB_HOST, DB_PORT, DB_DATABASE, DB_USERNAME, DB_PASSWORD
REDIS_HOST, REDIS_PASSWORD, REDIS_PORT
QUEUE_CONNECTION=redis, CACHE_STORE=redis, SESSION_DRIVER=redis
BROADCAST_CONNECTION=reverb
REVERB_APP_ID, REVERB_APP_KEY, REVERB_APP_SECRET, REVERB_HOST, REVERB_PORT, REVERB_SCHEME, REVERB_SCALING_ENABLED
FILESYSTEM_DISK=s3, AWS_ACCESS_KEY_ID, AWS_SECRET_ACCESS_KEY, AWS_DEFAULT_REGION=us-east-1,
AWS_BUCKET, AWS_ENDPOINT=http://minio:9000, AWS_URL=https://files.<host>, AWS_USE_PATH_STYLE_ENDPOINT=true
FCM_PROJECT_ID, FCM_CREDENTIALS_JSON (path), WEB_PUSH_VAPID_PUBLIC
CLAMAV_HOST, CLAMAV_PORT (PH3)
ADMIN_IP_ALLOWLIST=1.2.3.4,10.0.0.0/8
SENTRY_LARAVEL_DSN, SENTRY_TRACES_SAMPLE_RATE=0.2
MOBILE_MIN_SUPPORTED_VERSION=1.0.0
AI_ALLOW_PRIVATE_HOSTS=false          # true เฉพาะเมื่อใช้ self-host LLM ภายใน
AI_QUEUE_WORKERS=4                    # Horizon supervisor สำหรับ queue ai
AI_MOCK_PROVIDER_URL=http://mock-ai:8080/v1   # dev/CI เท่านั้น
# หมายเหตุ: base URL / API key / model ของ provider ไม่อยู่ใน env — ตั้งผ่าน Admin (FR-AI-011) เก็บเข้ารหัสใน DB
```

## Appendix B — Workflow สำหรับ AI Agent
```
1. อ่าน PRODUCT_SPEC.md §0 แล้วหา TASK ที่ได้รับ (เช่น TASK-BE-016)
2. รวบรวม: FR ที่ task อ้าง → AC ทุกข้อ → API/EVT ที่เกี่ยว → TC ที่ map (§12.9)
3. เขียน test ก่อน (ชื่อมี TC ID) ให้ fail → implement → ผ่าน
4. ถ้า spec ไม่ครอบคลุมสิ่งที่ต้องตัดสินใจ: เพิ่ม DEC-xxx ใน §15 พร้อมเหตุผล และเลือกทางที่ "ปลอดภัยกว่า/reversible กว่า"
5. ถ้าพบว่า spec ผิดหรือขัดกัน: เปิด OQ-xxx ใน §17, อย่าแก้ spec เอง
6. อัปเดต openapi.yaml ถ้าแตะ API; รัน pnpm gen:client
7. เพิ่มแถวใน §16 Changelog
8. PR description ต้องมี: TASK id, FR ids, TC ids ที่เพิ่ม, DEC/OQ ใหม่
```

## Appendix C — Parking Lot (ไอเดียที่ไม่ทำใน v1)
~~Reactions~~ *(ทำแล้ว — FR-MSG-012, DEC-098)* · ~~Pin message~~ *(ทำแล้ว — FR-PIN-001)* · ~~Forward~~ *(ทำแล้ว — FR-MSG-011, DEC-083)* · ~~Link preview~~ *(ทำแล้ว — FR-MSG-013, DEC-100)* · Threads · Voice message ·  Bots/Webhooks *(ทั่วไป — **ยกเว้น** partner API แบบ HMAC ของ public chat: สร้าง/อ่านสถานะ/ปิด/หมุนลิงก์ ห้อง support เท่านั้น ส่งข้อความหรือทำแทน user ไม่ได้ — DEC-061, §5.18)* · SSO · Scheduled messages · Message translation · Read-only announcement rooms · Custom emoji · Room templates · Desktop app (Tauri) · Guest access *(ทั่วไป — **ยกเว้น** public chat visitor: capability link 1 ใบ ต่อ 1 support conversation ไม่มี workspace identity และไม่เป็น member — DEC-060, §5.18)* · **AI**: @ai ในห้องแชท · สรุปห้องแชทด้วย AI (RAG) · แนบรูป/ไฟล์ให้ AI (FR-AI-016) · หลาย provider ให้ผู้ใช้เลือกโมเดล · tool use / function calling · แชร์ conversation เป็นลิงก์ · memory แยกต่อ workspace · Anthropic/OpenAI native provider

### DEC-RING-001 / Changelog 2026-09-11: recipient ringtone

FR-CALL-001: incoming 1-to-1 voice/video calls use a repeating recipient
ringtone for the existing 60-second eligibility window. Outgoing/group calls
remain unchanged. Silence, answer, decline, cancellation and session teardown
stop ringing. Browser playback requires a trusted gesture; expose Enable
ringtone when blocked. Native foreground playback respects silent mode and
stops when backgrounded. Native answering remains unimplemented. Background/terminated-app call
push for 1-to-1 web/PWA/FCM devices is implemented by DEC-095 / FR-NOTI-010 (2026-10-06); native Expo/CallKit ringing is still open. Mobile
production API/Reverb defaults use TLS. See docs/reviews/2026-09-11/ringtone.
