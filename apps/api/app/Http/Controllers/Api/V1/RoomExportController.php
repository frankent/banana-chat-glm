<?php

namespace App\Http\Controllers\Api\V1;

use App\Domain\Message\MessageSerializer;
use App\Enums\ActorType;
use App\Exceptions\ApiException;
use App\Http\Controllers\Controller;
use App\Http\Middleware\VerifyRoomExportToken;
use App\Models\Message;
use App\Models\Room;
use App\Models\RoomExportToken;
use App\Services\AuditLogger;
use Illuminate\Http\JsonResponse;
use Illuminate\Http\Request;

/**
 * API-247 / FR-REXT — the machine tier: read-only message export for a
 * per-room token holder (external summarizer integrations).
 *
 * ONE route, deliberately. The token already names its room, so the path room
 * is a binding cross-check rather than a locator: same workspace-scoped
 * resolution as MessageController::roomOrFail (404 for unknown/deleted/other
 * workspace), then the mismatch guard, then the API-041 cursor semantics
 * verbatim minus `around_seq` (a machine sweep never jumps to a search hit).
 *
 * Serialization is MessageSerializer::toArray WITHOUT the viewer overlay —
 * there is no viewer. `reactions`/`my_reaction` keys are therefore absent
 * (FR-MSG-012(c) already documents null as "omit both keys"); deleted
 * messages keep their seq tombstone exactly as the member timeline shows
 * them, and system rows come through with their `system_event` payload.
 * Sender identity IS included (username/display_name/avatar) — a stakeholder
 * summary of "who said what" is the entire point of the feature.
 *
 * ==== AUDIT — one row per successful sweep (FR-REXT-005) ===================
 * The customer requirement is an audit trail of the READ-SWEEPS themselves,
 * not just of token lifecycle. Every 200 response writes one append-only
 * `room_export.messages_read` row: token id + name, room, count, the seq
 * window actually served, the cursors asked for, user agent and IP. Failed
 * reads (401/403/404/410) write NOTHING — the trail records what a valid
 * credential consumed, and a prober burning bad tokens cannot inflate it.
 * This row is also the usageStatistics source of truth (no use_count column
 * drifts beside it).
 */
class RoomExportController extends Controller
{
    public function __construct(
        private readonly MessageSerializer $serializer,
        private readonly AuditLogger $audit,
    ) {}

    public function messages(Request $request, string $roomId): JsonResponse
    {
        /** @var RoomExportToken $token set by VerifyRoomExportToken */
        $token = $request->attributes->get(VerifyRoomExportToken::REQUEST_ATTRIBUTE);

        // Workspace-scoped through the context the middleware set: a room id
        // from ANOTHER workspace resolves to nothing → 404, never 403
        // (no cross-workspace existence oracle). Soft-deleted → 404.
        $room = Room::query()
            ->whereNull('deleted_at')
            ->findOrFail($roomId);

        // FR-ROOM-012 — an expired secret room denies the export tier too.
        // Same 410 ROOM_EXPIRED the member tier throws, checked BEFORE the
        // mismatch guard so a dead room never answers 403.
        if ($room->isExpired()) {
            throw ApiException::roomExpired($room->secret_expires_at?->toIso8601String());
        }

        // FR-REXT-003 — the binding. Both sides resolved, now compared.
        if ($room->id !== $token->room_id) {
            throw ApiException::rextRoomMismatch();
        }

        $data = $request->validate([
            'before_seq' => ['nullable', 'integer', 'min:1'],
            'after_seq' => ['nullable', 'integer', 'min:0'],
            'limit' => ['nullable', 'integer', 'min:1', 'max:100'],
        ]);

        $limit = (int) ($data['limit'] ?? 50);
        $before = isset($data['before_seq']) ? (int) $data['before_seq'] : null;
        $after = isset($data['after_seq']) ? (int) $data['after_seq'] : null;

        $query = Message::query()
            ->where('room_id', $room->id)
            ->with([
                'sender:id,username,display_name,avatar_attachment_id',
                'sender.avatarAttachment',
                'replyTo:id,room_id,seq,sender_id,body,deleted_at',
                'attachments',
                'mentions:id',
            ]);

        if ($after !== null) {
            // catch-up poll: ascending from the cursor (the summarizer's main
            // loop — remember the last seq, ask for everything after it)
            $messages = $query->where('seq', '>', $after)
                ->orderBy('seq')
                ->limit($limit + 1)
                ->get();
            $hasMoreAfter = $messages->count() > $limit;
            $messages = $messages->take($limit);
            $hasMoreBefore = $messages->isNotEmpty()
                && Message::query()->where('room_id', $room->id)->where('seq', '<', $messages->first()->seq)->exists();
        } else {
            // default / before_seq: latest page, ascending output
            $messages = collect();
            if ($before !== null) {
                $query->where('seq', '<', $before);
            }

            $latest = $query->orderByDesc('seq')->limit($limit + 1)->get();
            $hasMoreBefore = $latest->count() > $limit;
            $messages = $latest->take($limit)->reverse()->values();
            $hasMoreAfter = $messages->isNotEmpty()
                && Message::query()->where('room_id', $room->id)->where('seq', '>', $messages->last()->seq)->exists();
        }

        $serialized = $messages
            ->map(fn (Message $message) => $this->serializer->toArray($message))
            ->values()
            ->all();

        // FR-REXT-005 — the sweep itself is audited. Actorless (a machine
        // client is not a person) → ActorType::System with the token as the
        // target. Token ULID + name only: never the plaintext, never the hash.
        $this->audit->log(
            'room_export.messages_read',
            null,
            'room_export_token',
            $token->id,
            [
                'token_name' => $token->name,
                'room_id' => $room->id,
                'count' => count($serialized),
                'first_seq' => $serialized[0]['seq'] ?? null,
                'last_seq' => $serialized !== [] ? $serialized[count($serialized) - 1]['seq'] : null,
                'after_seq' => $after,
                'before_seq' => $before,
                'limit' => $limit,
                'has_more_after' => $hasMoreAfter,
                'user_agent' => mb_substr((string) $request->userAgent(), 0, 200),
            ],
            $room->workspace_id,
            $request,
            ActorType::System,
        );

        return response()->json([
            'data' => [
                'room' => [
                    'id' => $room->id,
                    'name' => $room->name,
                    'type' => $room->type->value,
                    'last_seq' => (int) $room->last_seq,
                ],
                'messages' => $serialized,
                'has_more_before' => $hasMoreBefore,
                'has_more_after' => $hasMoreAfter,
            ],
        ]);
    }
}
