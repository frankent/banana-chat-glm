# Room Export — integration guide

Read-only message export, one room at a time, on Banana Chat. This document is
everything an integrator needs to go from "an admin handed me a token" to a
working summarizer loop. It is written against the shipped code, not against a
plan.

**Production base URL:** `https://chat.gamecoms.net`
Every path below is absolute and already includes the `/api/v1` prefix.

---

## 1. What this is

Your server holds one token per room — `rex_` + 64 lowercase hex characters —
and that bearer token is the entire integration. No session, no login, no
workspace header, no membership: the token's room **is** its scope, and the
server establishes the workspace from the token row itself.

**What it is:**

- A **read-only transcript export** for scheduled integrations: summarizers,
  digest jobs, archivers, compliance sweeps.
- **One room per token.** A leaked token exposes exactly one room, never the
  workspace — issuance is per-room by design (DEC-107).
- **Cursor pagination over `seq`**, the same monotonic per-room sequence number
  the realtime channel uses, so catch-up polling is trivial (§6).
- **Sender identity included** — username, display name, avatar. "Who said
  what" is the entire point of the feature.

**What it is not:**

- **Not realtime.** No websockets on this tier — you poll (§6). The in-app
  `message.created` events are a different surface that a member account sees.
- **Not a write path.** Nothing here sends, edits, deletes, reacts or uploads.
  A read credential is the only credential.
- **Not cross-room.** There is no workspace-level export token; a second room
  means a second token (issued by that room's admins).
- **Not a viewer.** Messages serialize **without** the viewer overlay — the
  `reactions` / `my_reaction` keys are simply absent. Reaction data is not part
  of the export contract.
- **Not an attachment byte store.** `attachments[]` carries metadata plus
  *temporary signed URLs*; the durable byte surface is the member tier, which
  an export token cannot reach (§7.3).

---

## 2. Quickstart

### 0. Get a token (once, by a human)

Two paths, same result — the plaintext `rex_…` exists **exactly once** either
way. Whoever issues must be a room owner/admin, a workspace admin+/owner
(membership in the room is optional), or a system admin. A plain room member
cannot mint a token for the room they chat in — issuance is administration,
not participation.

- **Admin panel** → *Room Export Tokens* (System group) → **Issue export
  token** → pick the room, give it a name, optional expiry → copy `rex_…` from
  the one-time notification. It is never shown again.
- **API-249** with a member access token + workspace slug header:

```http
POST /api/v1/rooms/01JD7K4T9QWZ3MNR8VXCE5HBA2/export-tokens HTTP/1.1
Host: chat.gamecoms.net
Authorization: Bearer <member access token>
X-Workspace-Id: acme
Content-Type: application/json

{"name": "summarizer prod"}
```

```jsonc
// 201 — data.token.token is the plaintext. THIS response only.
{
  "data": {
    "token": {
      "id": "01JD7K5A1F6PZ8QW3ERTYNMB4C",
      "room_id": "01JD7K4T9QWZ3MNR8VXCE5HBA2",
      "name": "summarizer prod",
      "token_last4": "c1f8",          // display hint only
      "created_by": "01JD7K2…",        // issuer's ULID
      "expires_at": null,
      "last_used_at": null,
      "revoked_at": null,
      "created_at": "2026-12-14T05:00:49+00:00",
      "token": "rex_c1f8…64 hex chars…" // ← the credential, once
    }
  }
}
```

Put the plaintext straight into your secret manager. There is **no endpoint
anywhere that returns it again** — if it is lost, the only recovery is
revoke + reissue (§5.4).

### 1. First read

```http
GET /api/v1/export/rooms/01JD7K4T9QWZ3MNR8VXCE5HBA2/messages HTTP/1.1
Host: chat.gamecoms.net
Authorization: Bearer rex_c1f8…
```

```jsonc
// 200 — the latest page, ascending. Trimmed to one message.
{
  "data": {
    "room": {
      "id": "01JD7K4T9QWZ3MNR8VXCE5HBA2",
      "name": "Engineering",
      "type": "group",
      "last_seq": 5
    },
    "messages": [
      {
        "id": "01JD7K6X…",
        "room_id": "01JD7K4T9QWZ3MNR8VXCE5HBA2",
        "workspace_id": "01JD7K3P…",
        "sender_id": "01JD7K2F…",
        "sender": {
          "id": "01JD7K2F…",
          "username": "somchai",
          "display_name": "Somchai J.",
          "avatar_attachment_id": null,
          "avatar": null
        },
        "type": "text",
        "body": "Morning all — deploy window for the export API is 14:00 UTC.",
        "seq": 1,
        "client_message_id": "ca134953-…",
        "reply_to": null,
        "forwarded_from": null,
        "system_event": null,
        "edited_at": null,
        "edit_count": 0,
        "deleted_at": null,
        "delete_reason": null,
        "created_at": "2026-12-14T04:59:15+00:00",
        "mentions": [],
        "attachments": []
      }
    ],
    "has_more_before": false,
    "has_more_after": false
  }
}
```

### 2. Catch-up loop (the summarizer's main loop)

Remember the last `seq` you processed (start at `0`, or at `room.last_seq` if
you only want new messages), then poll:

```text
every 30 s:
    GET …/messages?after_seq=<last_seq>&limit=100
    process messages in order        (always ascending)
    if messages: last_seq = messages[-1].seq
    if has_more_after: repeat immediately — the page was truncated,
                       there is more between <last_seq> and now
```

`after_seq` returns everything **strictly greater than** the cursor, so the
loop never re-processes a message and never needs dedupe state beyond
`last_seq`.

### 3. Backfill (history, newest → oldest)

```text
before = null
loop:
    GET …/messages?limit=100[&before_seq=<before>]
    prepend messages                  (page is ascending; newest page first)
    if not has_more_before: break
    before = messages[0].seq           (oldest seq on this page)
```

---

## 3. How it fits together

```text
 ┌────────────┐  issue (Filament or API-249)   ┌──────────────────────┐
 │ room admin │ ─────────────────────────────▶ │  room_export_tokens  │
 └────────────┘   plaintext shown ONCE         │  (sha256 at rest)    │
                                               └──────────┬───────────┘
 ┌────────────┐  Authorization: Bearer rex_…              │ sha256 equality
 │ your bot   │ ─────────────────────────────────────────▶│ lookup → workspace
 │ (machine)  │  GET /export/rooms/{room}/messages        │ + room binding
 └────────────┘ ◀─────────────────────────────────────────│
                200 {room, messages[], has_more_*}        │
                + one audit row per 200                   ▼
                                              ┌──────────────────────┐
                                              │ room_export audit    │
                                              │ token_issued         │
                                              │ messages_read (×N)   │
                                              │ token_revoked        │
                                              └──────────────────────┘
```

Two tiers touch the same table:

| Tier | Auth | Endpoints | Who |
|---|---|---|---|
| **Machine** (this guide's focus) | `Bearer rex_…` — the token alone | API-247 read | your summarizer server |
| **Member** | member access token + `X-Workspace-Id` | API-248 list · API-249 issue · API-250 revoke | the humans who manage tokens |

The machine tier is deliberately **not a guard**: `VerifyRoomExportToken`
(alias `export.token`) resolves the token, checks it fail-closed (§4.2), sets
the workspace context **from the token row** — a summarizer is a member of
nothing — and the controller then binds the path room against the token's room.
Every failure is a `REXT_*`-shaped API error, never an auth-guard redirect.

Token lifecycle: **issue** (plaintext once) → **read sweeps** (each 200 audited,
`last_used_at` throttled to ≤1 write/min/token) → **revoke** (an UPDATE, not a
delete — the row and its audit trail survive) or **rotate** (revoke + reissue;
available in the Filament list — a future `expires_at` carries over, a past one
is dropped rather than silently extending a time-boxed credential).

---

## 4. Authentication

### 4.1 The token

- Format: `rex_` + exactly 64 **lowercase** hex characters.
- At rest: **sha256 of the plaintext** (`token_hash`, unique) + a 4-char
  display hint (`token_last4`). Verified by *equality* — the hash of what you
  present **is** the lookup key. A database dump without the plaintext yields
  nothing usable.
- Plaintext exists in exactly two places, both at issuance: the API-249
  response and the Filament one-time notification (`Cache-Control: no-store`).
- Per-room binding: `room_id` on the row **is** the scope. The token reads its
  room and no other (a mismatched path is a 403, §8).

### 4.2 Verification order (fail-closed, cheapest first)

1. Bearer present and shaped `rex_[0-9a-f]{64}` (regex anchored so a trailing
   newline cannot sneak through).
2. sha256 lookup — **no global scopes**: the token is what establishes the
   workspace.
3. Not revoked.
4. Not past `expires_at`.
5. The token's workspace still exists.

Steps 2, 3 and 5 all fail as **one** code — `REXT_TOKEN_INVALID` (401) —
because an unauthenticated prober must not learn which tokens exist. Expiry
gets its own code (`REXT_TOKEN_EXPIRED`) because the holder always knows their
own expiry; telling them is kind, not a leak.

On success the middleware also stamps `last_used_at` (throttled: at most one
write per minute per token) and attaches the token row to the request.

### 4.3 What the token survives

- **Revoked** → 401 `REXT_TOKEN_INVALID` immediately, same code as unknown.
- **Expired** → 401 `REXT_TOKEN_EXPIRED` with `details.expires_at`.
- **Workspace archived** → **still reads.** The tier is read-only end to end;
  the archived-workspace read-only semantics apply. (The partner HMAC tier
  demands Active because partners *write* — this tier never does.)
- **Room soft-deleted** → 404. The token row survives the soft delete; the
  member-tier routes also 404 on it, so there is nothing to read through.
- **DM rooms** → work; both DM parties are `RoomRole::Member`, so issuing a
  DM's token is a workspace-admin act (the customer story is group rooms).

---

## 5. Endpoint reference

All responses use the standard `{data: …}` envelope; all errors use
`{error: {code, message, request_id, details?}}`. `error.message` is
human-facing (localized); **`error.code` is the machine-facing one.**

### 5.1 API-247 — read messages (machine tier)

```
GET /api/v1/export/rooms/{room}/messages
Authorization: Bearer rex_<64 hex>
```

| Query | Rules | Meaning |
|---|---|---|
| `after_seq` | integer ≥ 0 | everything with `seq >` the cursor, ascending — the catch-up poll |
| `before_seq` | integer ≥ 1 | the latest page strictly older than the cursor, returned ascending |
| `limit` | 1–100, default **50** | page size |

- **`after_seq` wins when both are sent** (a sweep never jumps around).
- Output is **always ascending** by `seq`, whatever mode.
- Default (no cursors) = the latest page.
- Response: `{data: {room: {id, name, type, last_seq}, messages: […], has_more_before, has_more_after}}` —
  the `has_more_*` flags say whether served pages exist on each side of the
  window actually returned. See §7 for the message object.

Failures: 401 ×2 codes · 403 `REXT_ROOM_MISMATCH` · 404 `NOT_FOUND`
(unknown / soft-deleted / other-workspace room — workspace-scoped resolution,
no oracle) · 410 `ROOM_EXPIRED` (expired secret room, checked **before** the
mismatch guard) · 422 `VALIDATION_FAILED` · 429 `RATE_LIMITED` (§9).

Every 200 writes one `room_export.messages_read` audit row (§10). Failed
reads write nothing.

### 5.2 API-248 — list the room's tokens (member tier)

```
GET /api/v1/rooms/{room}/export-tokens
Authorization: Bearer <member access token>
X-Workspace-Id: <workspace slug>
```

Masked rows only — `id`, `room_id`, `name`, `token_last4`, `created_by`,
`expires_at`, `last_used_at`, `revoked_at`, `created_at`. **No plaintext on
any row, ever.** Revoked included (hiding history would make a leaked-token
investigation blind), newest first (`created_at` + ULID tiebreak), capped 100.

403 `ROOM_FORBIDDEN` if the caller is not a room admin+/ws admin+/system admin
· 404 unknown or soft-deleted room.

### 5.3 API-249 — issue a token (member tier)

```
POST /api/v1/rooms/{room}/export-tokens
Authorization: Bearer <member access token>
X-Workspace-Id: <workspace slug>
Content-Type: application/json

{"name": "summarizer prod", "expires_at": "2027-01-01T00:00:00+00:00"}
```

| Field | Rules |
|---|---|
| `name` | required, 1–80 chars — an internal reference (shown in audits + the Filament list) |
| `expires_at` | optional; must be a **future** date, else 422 |

**201** with the row plus `token` = the plaintext — the one and only place it
exists on the wire. Throttled `export-issue` (10/min per user). 422
validation · 403 `ROOM_FORBIDDEN` · 404 · 429.

### 5.4 API-250 — revoke (member tier)

```
DELETE /api/v1/rooms/{room}/export-tokens/{tokenId}
```

**204**, idempotent — a retried DELETE is 204 again with no second audit row
(the service no-ops on an already-revoked row). Resolved **by room + id**: a
room admin of room A guessing room B's ULID through A's path gets 404.
Revocation is a row UPDATE, so the audit trail and room provenance survive.

Lost the plaintext instead of storing it? Revoke this way, then API-249 again.

---

## 6. Cursors & polling

The cursor contract is the member message API's (API-041) verbatim, minus
`around_seq` — a machine sweep never jumps to a search hit.

| Mode | Query | Returns |
|---|---|---|
| Latest page | *(none)* | the newest `limit` messages, ascending |
| Catch-up | `?after_seq=N` | everything `seq > N`, ascending, oldest first |
| Backwards | `?before_seq=N` | the newest `limit` messages with `seq < N`, ascending |

Rules that matter in practice:

1. **`after_seq` wins** when both cursors are present.
2. `limit` caps at 100; the default is 50. Bigger pages do not exist.
3. `seq` is per-room, monotonic, and **contiguous** — every row (text, media,
   system events, deleted tombstones) holds its seq slot. Do not assume
   "message count = seq span"; filter on `type` if you count only chatter.
4. Output ordering is always ascending — a backwards page still comes back
   oldest→newest; reverse it yourself if you want newest-first.
5. `has_more_after` on a catch-up page means the page truncated: more messages
   exist beyond what you just got — drain immediately, don't wait for the next
   tick (§2.2).
6. Poll budget: `export-read` allows 120 req/min per token — a 30 s loop uses
   2/min, leaving ~118/min for backfill bursts (§9).

---

## 7. Message shape

### 7.1 The message object

| Field | Notes |
|---|---|
| `id`, `room_id`, `workspace_id` | ULIDs |
| `sender_id`, `sender` | `sender` = `{id, username, display_name, avatar_attachment_id, avatar}`; `avatar` = `{sm, md, animated}` or `null`. System rows may carry `sender: null`. |
| `type` | `text` · `system` · `media` · `file` |
| `body` | text body; `null` on a tombstone |
| `seq` | the cursor — per-room, monotonic |
| `client_message_id` | the sender's dedupe UUID (echoed back as stored) |
| `reply_to` | `{id, seq, sender_id, snippet, deleted}` or `null` — `snippet` is the original's first 100 chars (`"[ไฟล์แนบ]"` when it had no body, `null` when the original was deleted) |
| `forwarded_from` | FR-MSG-011 snapshot `{sender_id, display_name, message_id, room_id, created_at}` or `null` |
| `system_event` | payload on `type: "system"` rows (joins, pins, …); `null` otherwise and on tombstones |
| `edited_at`, `edit_count` | edit history |
| `deleted_at`, `delete_reason` | tombstone markers — see §7.2 |
| `created_at` | ISO-8601 |
| `mentions` | array of mentioned **user ULIDs** (empty on tombstones) |
| `attachments` | array — see §7.3 (empty on tombstones) |

**Absent by design:** `reactions` and `my_reaction`. The export serializes
without the viewer overlay, so those keys never appear — not empty, *absent*.
Don't write code that expects them.

### 7.2 Tombstones

A deleted message keeps its row and its `seq` exactly as the member timeline
shows it: `deleted_at` + `delete_reason` set, and the content dropped —
`body: null`, `mentions: []`, `attachments: []`, `forwarded_from: null`,
`system_event: null`. A summarizer that counts or renders messages should skip
rows where `deleted_at != null` (or handle them as "message deleted", which is
sometimes the point).

### 7.3 Attachments

Each entry is the standard attachment serializer object:

```jsonc
{
  "id": "01JD7K7…",
  "kind": "image",              // image · video · audio · file
  "status": "ready",            // ready · processing · failed (only ready carries URLs)
  "original_name": "deploy-plan.png",
  "mime_type": "image/png",
  "size_bytes": 284512,
  "width": 1920, "height": 1080, "duration_ms": null,
  "urls": {
    "original": "https://files…/…?signature=…",   // TEMPORARY signed URL
    "thumb_sm": "…", "thumb_md": "…", "poster": "…"
  }
}
```

The URLs are **temporary signed URLs** with an expiry — fetch them while
fresh, or re-read the page later for new ones. The durable download surface is
the member tier, which a `rex_` token cannot reach; if your integration needs
guaranteed-retryable bytes, download promptly during the sweep.

---

## 8. Errors

Envelope (every failure on this feature):

```json
{
  "error": {
    "code": "REXT_ROOM_MISMATCH",
    "message": "token นี้ถูกออกสำหรับห้องอื่น",
    "request_id": "01M9SH85D2Z41WKXP87RGGKZ5Z",
    "details": {}
  }
}
```

| Code | HTTP | Tier | Meaning | Action |
|---|---|---|---|---|
| `REXT_TOKEN_INVALID` | 401 | machine | Bearer missing, malformed, unknown, **revoked**, or its workspace is gone — all share this one code on purpose (no enumeration oracle) | Check `Authorization: Bearer rex_…` spelling and the 64-hex length; confirm the token was issued and not revoked. A 401 on a token that *was* working means revoked. |
| `REXT_TOKEN_EXPIRED` | 401 | machine | Known, unrevoked token past `expires_at` — its own code because the holder always knows their own expiry | Read `details.expires_at`; reissue (API-249 or Filament) and update your secret store. |
| `REXT_ROOM_MISMATCH` | 403 | machine | The token is valid but was issued for a different room than the path | One token reads exactly one room — check you didn't paste another room's ULID into the path. |
| `NOT_FOUND` | 404 | machine | Unknown, soft-deleted, or another-workspace room (workspace-scoped through the token — no oracle) | The room id came from the issue response (`room_id`) — reuse that exact value. |
| `ROOM_EXPIRED` | 410 | machine | The room is an expired secret room (checked before the mismatch guard, so a dead room never answers 403) | The room itself is gone — same 410 the member timeline gives. |
| `VALIDATION_FAILED` | 422 | both | Bad cursor/limit (`after_seq` < 0, `before_seq` < 1, `limit` > 100) or bad issue body (`name` missing/>80, `expires_at` not future) | Fix the query/body; `details.errors` lists the fields. |
| `ROOM_FORBIDDEN` | 403 | member | Caller is not a room admin+, ws admin+/owner, or system admin | A plain room member cannot mint tokens — ask a room/ws admin, or issue via Filament. |
| `RATE_LIMITED` | 429 | both | A named limiter tripped (§9) | Back off per `Retry-After` / `details.retry_after_seconds`. |

Quote the `request_id` when you raise anything with us and we can go straight
to the log line.

---

## 9. Rate limits

Named limiters (never numeric), defined in `AppServiceProvider`:

| Limiter | Budget | Keyed on | Applies to |
|---|---|---|---|
| `export-read` | **120/min** | `sha1(bearer)` — the raw credential never touches a cache key; a bearless prober falls back to IP | API-247 |
| `export-issue` | **10/min** | the acting user | API-249 (issuance is rare by design; this stops an accident-loop of token sprawl) |

Per **token**, not per IP: a summarizer polls from one server, and a second
integration on the same egress must not eat its budget. 120/min is a 30 s poll
loop (2/min) with room to page through history — a full backfill of a 10k-message
room at `limit=100` is 100 requests, well inside a minute's spare budget.

---

## 10. Audit trail

Append-only `room_export` audit rows (visible to system admins; the target of
every row is the token):

| Action | Actor | Context |
|---|---|---|
| `token_issued` | the issuing user | token name + room context — **never** the plaintext nor the digest |
| `messages_read` | **system** (`actor_id` NULL — a machine client is not a person) | `token_name`, `room_id`, `count`, `first_seq`, `last_seq`, `after_seq`, `before_seq`, `limit`, `has_more_after`, `user_agent` (≤200 chars), plus the request IP |
| `token_revoked` | the revoking user | — (a re-revoked token writes no second row) |

Consequences worth knowing:

- **One row per successful sweep** — the trail records what a valid credential
  *consumed*. Failed reads (401/403/404/410) write nothing, so a prober burning
  bad tokens cannot inflate it.
- These rows are the **usage source of truth** — there is deliberately no
  `use_count` column drifting beside them. (`last_used_at` on the token row is
  a throttled convenience, ≤1 write/min.)
- A revoked token's read history survives revocation — revoke is an UPDATE.

---

## 11. Security notes

For the people reviewing your integration (or yours reviewing yourself):

- **Read-only end to end** — the token can never write, even if a bug tried:
  the route group has exactly one GET.
- **Blast radius = one room.** Per-room binding means a leaked token exposes
  one conversation, and revoking it is one row UPDATE that takes effect on the
  next request (no cache in front of the token check).
- **No enumeration oracle.** Unknown / revoked / workspace-gone share
  `REXT_TOKEN_INVALID`; cross-workspace room ids 404 like unknown ones.
- **sha256 at rest, equality lookup** — no APP_KEY ciphertext, no decrypt step,
  no rotation failure mode on this path (DEC-107).
- **Revocation by room + id** — room A's admin cannot revoke room B's token
  through A's path.
- **Limiters keyed on `sha1(bearer)`** — the raw credential never appears in a
  cache key.
- **Store the plaintext server-side.** It is a bearer credential: your secret
  manager, not a repo, not a spreadsheet, not a log line. (The Filament
  notification says exactly this.)
- **`token_last4` is display-only** — a hint for humans matching a token to a
  row, nothing more.

---

## 12. Troubleshooting

**401 `REXT_TOKEN_INVALID` right after issuance.**
Usually a copy artifact: trailing whitespace/newline from the notification,
or the `last4` hint pasted instead of the full token. The regex demands exactly
`rex_` + 64 lowercase hex, nothing else.

**401 `REXT_TOKEN_INVALID` on a token that worked yesterday.**
Revoked (same code as unknown, by design). Check the Filament list / API-248 —
the row's `revoked_at` says who-ish and when; then reissue.

**401 `REXT_TOKEN_EXPIRED`.**
`details.expires_at` tells you when it died. If you set the expiry, reissue
with a longer one (or none) — and note Rotate in Filament carries a *future*
expiry over but drops a past one.

**403 `REXT_ROOM_MISMATCH`.**
Valid token, wrong path room. The `room_id` in the issue response is the
authoritative path value — copy it, don't re-derive it.

**404 on a room you know exists.**
Either soft-deleted (the export tier 404s like the member tier) or it belongs
to another workspace than the token's. The token's workspace is established
from the token row — you cannot cross over by changing the path.

**410 `ROOM_EXPIRED`.**
The room is an expired *secret* room. Checked before the mismatch guard, so
this outranks a 403 you might otherwise expect.

**Empty `messages` but `has_more_before: true`.**
You're at the tail: the page you asked for is newer than… actually check the
cursors — an `after_seq` past the room's `last_seq` legitimately returns zero
messages with both flags false. `has_more_*` describes the window *around the
returned page*, not the room's total.

**Gaps in `seq` across pages.**
There are none within a room — seq is contiguous and tombstones hold their
slot. If your *processed* log has gaps, the bug is in your cursor advance
(remember: always advance to the **last returned** seq, and drain while
`has_more_after`).

**"Where are the reactions?"**
Absent by contract (§7.1) — the export has no viewer, so the overlay keys are
omitted, not emptied.

**429 mid-loop.**
`export-read` is per token: another integration sharing the same token is
eating the budget. Issue a second token (same room) for the second poller, or
slow down / lower `limit`.

---

## Reference

Internal markers used throughout (quote them, with the failing `request_id`,
when you raise anything):

- **FR-REXT-001..006** — the requirements (§5.19 of the product spec)
- **DEC-107** — why a per-room bearer with sha256-at-rest, and every rejected
  alternative
- **API-247..250** — the four endpoints above
- **`openapi.yaml`** — paths `/export/rooms/{roomId}/messages`,
  `/rooms/{roomId}/export-tokens[/{tokenId}]`; security scheme `roomExportToken`
- **Bruno collection** — `resources/docs/room-export/bruno/` (no signer needed:
  plain bearer headers, export-read + member-tier manage folders)

Where this document and `openapi.yaml` disagree, **this document matches the
running service** — it is verified against the controllers, the serializer and
the middleware, and re-verified live (see the FR-REXT test report in the repo).
