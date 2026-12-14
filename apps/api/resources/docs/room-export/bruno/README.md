# Room Export — Bruno collection

A runnable client for the Banana Chat **Room Export** API (FR-REXT,
API-247..250): the machine-tier read sweep and the member-tier token
management, side by side.

No signing, no scripts — the whole feature is plain bearer headers. (The
sibling Public Chat collection ships a collection-level HMAC signer; this one
deliberately does not.)

---

## 1. Open it

1. Install [Bruno](https://www.usebruno.com/) (desktop app, free).
2. **Open Collection** → point it at this folder (the one containing
   `bruno.json`).
3. You should see two folders: `01 Export`, `02 Manage`.

## 2. Set the variables

Pick the **production** or **local** environment and fill:

| Var | Used by | What |
|---|---|---|
| `room_id` | both | the room ULID — copy it from the issue response (`room_id`), never re-derive it |
| `export_token` | 01 Export | the `rex_…` plaintext from issuance (shown exactly once) |
| `member_token` | 02 Manage | a member access token of a room admin+/ws admin+ |
| `workspace_id` | 02 Manage | the workspace **slug** (the `X-Workspace-Id` header value) |
| `token_id` | 02 Manage (revoke) | paste from the issue response or `02 Manage → list` |
| `after_seq` / `before_seq` | 01 Export | cursor samples — 0 = "everything", 50 = a mid-room page |

## 3. Run in order

**01 Export** — the integration itself:

1. `API-247 read latest page` — the default read; note `data.room.last_seq`.
2. `API-247 catch-up poll (after_seq)` — the summarizer's main loop query.
3. `API-247 backwards page (before_seq)` — history backfill query.

**02 Manage** — the human side:

1. `API-248 list tokens` — masked rows, revoked included.
2. `API-249 issue token` — **copy `data.token.token` out of the response**;
   it exists nowhere else, ever.
3. `API-250 revoke token` — idempotent 204.

The requests carry `tests {…}` blocks asserting the contract (status + shape),
so Bruno's test runner doubles as a smoke test of the deployment.
