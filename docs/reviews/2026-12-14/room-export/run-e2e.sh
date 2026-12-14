#!/usr/bin/env bash
# FR-REXT live E2E — room export read-only message API.
# Runs against a live `php artisan serve` on :8000 (dev postgres :5433,
# redis :6380, reverb :8088). Every step saves status+body under out/ and
# appends a line to the summary matrix.
#
# Usage: ./run-e2e.sh [out-dir]
set -u
API="http://127.0.0.1:8000/api/v1"
OUT="${1:-$(cd "$(dirname "$0")" && pwd)}"
mkdir -p "$OUT/responses"
MATRIX="$OUT/matrix.txt"
: > "$MATRIX"

WS_ID=$(docker run --rm --network host -v "$REPO:/work" -w /work/apps/api "$IMG" php artisan tinker --execute="echo App\\Models\\Workspace::where('slug','acme')->sole()->id;" 2>/dev/null)
ROOM=$(docker run --rm --network host -v "$REPO:/work" -w /work/apps/api "$IMG" php artisan tinker --execute="echo App\\Models\\Room::query()->where('name','Engineering')->where('workspace_id','$WS_ID')->sole()->id;" 2>/dev/null)
ROOM_B=$(docker run --rm --network host -v "$REPO:/work" -w /work/apps/api "$IMG" php artisan tinker --execute="echo App\\Models\\Room::query()->where('name','Design')->where('workspace_id','$WS_ID')->sole()->id;" 2>/dev/null)
EXPIRED_TOKEN=$(docker run --rm --network host -v "$REPO:/work" -w /work/apps/api "$IMG" php artisan tinker --execute="
\$ws = App\\Models\\Workspace::where('slug','acme')->sole();
\$room = App\\Models\\Room::query()->where('name','Engineering')->where('workspace_id',\$ws->id)->sole();
\$plain = App\\Models\\RoomExportToken::generateToken();
App\\Models\\RoomExportToken::withoutGlobalScopes()->create(['workspace_id'=>\$ws->id,'room_id'=>\$room->id,'name'=>'e2e-expired','token_hash'=>App\\Models\\RoomExportToken::hashToken(\$plain),'token_last4'=>substr(\$plain,-4),'expires_at'=>now()->subDay()]);
echo \$plain;" 2>/dev/null)

step() { # step <id> <name> <curl-args...>
  local id="$1" name="$2"; shift 2
  local body file="$OUT/responses/$1.json"
  body=$(curl -s -o "$OUT/responses/$id.json" -w '%{http_code}' "$@")
  printf '%-6s %-58s %s\n' "$id" "$name" "$body" | tee -a "$MATRIX"
  LAST="$body"
}

j() { python3 -m json.tool "$OUT/responses/$1.json" 2>/dev/null | head -"${2:-40}"; }

echo "ws=$WS_ID room=$ROOM roomB=$ROOM_B" | tee "$MATRIX"

# ---------------------------------------------------------------- E01/E02
step E01 "health" "$API/health"
LOGIN=$(curl -s -X POST "$API/auth/login" -H 'Content-Type: application/json' -d '{"username":"tony","password":"Password123!","device":{"platform":"web","name":"e2e"}}')
TONY=$(echo "$LOGIN" | python3 -c 'import sys,json;print(json.load(sys.stdin)["access_token"])')
WSH="X-Workspace-Id: acme"
AUTH="Authorization: Bearer $TONY"

# ---------------------------------------------------------------- E03 issue
step E03 "API-249 issue token (201, plaintext once)" -X POST "$API/rooms/$ROOM/export-tokens" \
  -H "$AUTH" -H "$WSH" -H 'Content-Type: application/json' -d '{"name":"e2e summarizer"}'
PLAIN=$(python3 -c 'import json;print(json.load(open("'"$OUT"'/responses/E03.json"))["data"]["token"]["token"])')
TOKEN_ID=$(python3 -c 'import json;print(json.load(open("'"$OUT"'/responses/E03.json"))["data"]["token"]["id"])')
BEARER="Authorization: Bearer $PLAIN"

# ---------------------------------------------------------------- reads
step E05 "API-247 default read (latest page, ascending)" -H "$BEARER" "$API/export/rooms/$ROOM/messages"
step E06 "API-247 after_seq=3 (catch-up poll)" -H "$BEARER" "$API/export/rooms/$ROOM/messages?after_seq=3"
step E07 "API-247 before_seq=4 (page backwards)" -H "$BEARER" "$API/export/rooms/$ROOM/messages?before_seq=4"
step E08 "API-247 limit=2 (latest two)" -H "$BEARER" "$API/export/rooms/$ROOM/messages?limit=2"
step E08b "API-247 limit=101 (422)" -H "$BEARER" "$API/export/rooms/$ROOM/messages?limit=101"

# ---------------------------------------------------------------- verify
step E09 "no bearer (401 REXT_TOKEN_INVALID)" "$API/export/rooms/$ROOM/messages"
step E10 "malformed bearer rex_short (401)" -H "Authorization: Bearer rex_short" "$API/export/rooms/$ROOM/messages"
step E11 "well-formed unknown token (401, no oracle)" -H "Authorization: Bearer rex_$(head -c32 /dev/urandom | xxd -p)" "$API/export/rooms/$ROOM/messages"

# Design-room token on the Engineering path -> mismatch
step E12a "issue Design-room token" -X POST "$API/rooms/$ROOM_B/export-tokens" \
  -H "$AUTH" -H "$WSH" -H 'Content-Type: application/json' -d '{"name":"design digest"}'
PLAIN_B=$(python3 -c 'import json;print(json.load(open("'"$OUT"'/responses/E12a.json"))["data"]["token"]["token"])')
step E12 "token of Design on Engineering path (403 REXT_ROOM_MISMATCH)" -H "Authorization: Bearer $PLAIN_B" "$API/export/rooms/$ROOM/messages"
step E13 "Design token on its own path (200)" -H "Authorization: Bearer $PLAIN_B" "$API/export/rooms/$ROOM_B/messages"
step E14 "unknown room ULID (404 NOT_FOUND)" -H "$BEARER" "$API/export/rooms/01J0000000000000000000000/messages"
step E15 "expired token (401 REXT_TOKEN_EXPIRED)" -H "Authorization: Bearer $EXPIRED_TOKEN" "$API/export/rooms/$ROOM/messages"

# ---------------------------------------------------------------- rights
step E16 "somchai (plain member) issues (403 ROOM_FORBIDDEN)" -X POST "$API/rooms/$ROOM/export-tokens" \
  -H "Authorization: Bearer $(curl -s -X POST "$API/auth/login" -H 'Content-Type: application/json' -d '{"username":"somchai","password":"Password123!","device":{"platform":"web","name":"e2e"}}' | python3 -c 'import sys,json;print(json.load(sys.stdin)["access_token"])')" \  -H "$WSH" -H 'Content-Type: application/json' -d '{"name":"sneaky"}'

# ---------------------------------------------------------------- list
step E17 "API-248 list tokens (masked, newest first)" -H "$AUTH" -H "$WSH" "$API/rooms/$ROOM/export-tokens"

# ---------------------------------------------------------------- revoke
step E18 "API-250 revoke (204)" -X DELETE "$API/rooms/$ROOM/export-tokens/$TOKEN_ID" -H "$AUTH" -H "$WSH"
step E19 "revoked token reads (401, same code as unknown)" -H "$BEARER" "$API/export/rooms/$ROOM/messages"
step E20 "revoke again (idempotent 204)" -X DELETE "$API/rooms/$ROOM/export-tokens/$TOKEN_ID" -H "$AUTH" -H "$WSH"

# ---------------------------------------------------------------- audit
docker run --rm --network host -v "$REPO:/work" -w /work/apps/api "$IMG" php artisan tinker --execute="
foreach (App\\Models\\AuditLog::query()->where('target_type','room_export_token')->orderBy('created_at')->get() as \$a) {
  echo \$a->action.' actor='.(\$a->actor_id ? 'user' : 'system').' ctx='.json_encode(array_intersect_key(\$a->context ?? [], array_flip(['count','first_seq','last_seq','name','token_name']))).PHP_EOL;
}" 2>/dev/null | tee "$OUT/responses/E21-audit.txt" > "$OUT/responses/E21.json"
printf '%-6s %-58s %s\n' "E21" "audit rows (see responses/E21-audit.txt)" "ok" | tee -a "$MATRIX"

echo
echo "PLAIN TOKEN: $PLAIN"
echo "TOKEN ID:    $TOKEN_ID"
