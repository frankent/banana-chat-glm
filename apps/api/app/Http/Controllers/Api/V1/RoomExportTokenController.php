<?php

namespace App\Http\Controllers\Api\V1;

use App\Domain\Room\RoomPolicy;
use App\Domain\RoomExport\RoomExportTokenService;
use App\Exceptions\ApiException;
use App\Http\Controllers\Controller;
use App\Models\Room;
use App\Models\RoomExportToken;
use App\Models\RoomMember;
use App\Models\User;
use Illuminate\Http\JsonResponse;
use Illuminate\Http\Request;
use Illuminate\Support\Carbon;

/**
 * API-248..250 / FR-REXT-001/002/006 — the member tier: a room's owner or
 * admin issues, lists and revokes that room's export tokens.
 *
 * WHO MAY ACT — RoomPolicy::isRoomAdmin, the same gate PATCH-room-settings
 * uses: room admin+ for that room, or workspace admin+/owner (who outranks
 * any room role), or a system admin. Consequences worth stating:
 *  - a plain room MEMBER cannot mint a read credential for the room they chat
 *    in (issuance is administration, not participation);
 *  - a DM has both parties at RoomRole::Member, so isRoomAdmin falls through
 *    to the workspace check — DM export tokens are a workspace-admin act
 *    (FR-REXT-002, the customer story is group rooms; DM works, it is just
 *    gated one level up);
 *  - a workspace admin who is NOT in the room may act: membership is nullable
 *    in the gate, exactly like RoomController's settings path.
 *
 * Resolution order matches MessageController: roomOrFail under the
 * workspace.context scope (other-workspace room id → 404), THEN the policy
 * 403 — so the policy never leaks a room it could not resolve.
 *
 * LISTING is masked: id, name, last4, state, timestamps, creator. The
 * plaintext exists only in the API-249 response and the Filament issuance
 * notification — there is no endpoint anywhere that returns it again, which
 * is what makes "lost token → revoke and reissue" the only recovery path.
 */
class RoomExportTokenController extends Controller
{
    public function __construct(
        private readonly RoomPolicy $policy,
        private readonly RoomExportTokenService $tokens,
    ) {}

    /**
     * API-248 — every token of the room, newest first, revoked included (the
     * audit of who-had-what is the admin's job; hiding history would make a
     * leaked-token investigation blind). Capped at 100.
     */
    public function index(Request $request, string $roomId): JsonResponse
    {
        $room = $this->roomOrFail($roomId);
        $this->assertManager($room, $request->user());

        $tokens = RoomExportToken::query()
            ->where('room_id', $room->id)
            // 'id' tie-break: ULIDs are monotonic, so two tokens issued within
            // the same second still list newest-first deterministically.
            ->orderByDesc('created_at')
            ->orderByDesc('id')
            ->limit(100)
            ->get();

        return response()->json([
            'data' => [
                'tokens' => $tokens->map(fn (RoomExportToken $token) => $this->present($token))->values()->all(),
            ],
        ]);
    }

    /**
     * API-249 — issue. 201 with the plaintext EXACTLY ONCE.
     */
    public function store(Request $request, string $roomId): JsonResponse
    {
        $data = $request->validate([
            'name' => ['required', 'string', 'max:80'],
            'expires_at' => ['nullable', 'date', 'after:now'],
        ]);

        $room = $this->roomOrFail($roomId);
        $this->assertManager($room, $request->user());

        $result = $this->tokens->issue(
            $room,
            (string) $data['name'],
            $request->user(),
            isset($data['expires_at']) ? Carbon::parse($data['expires_at']) : null,
        );

        return response()->json([
            'data' => [
                'token' => $this->present($result['token'], $result['plain_token']),
            ],
        ], 201);
    }

    /**
     * API-250 — revoke. Idempotent 204: a retried DELETE (the integrator's
     * retry policy, not ours) must not 404 or double-audit; the service
     * no-ops on an already-revoked row (FR-PCHAT-032 precedent).
     *
     * The token is resolved BY ROOM + id, never by id alone — a room admin of
     * room A must not be able to revoke room B's token by guessing its ULID
     * with A in the path.
     */
    public function destroy(Request $request, string $roomId, string $tokenId): JsonResponse
    {
        $room = $this->roomOrFail($roomId);
        $this->assertManager($room, $request->user());

        $token = RoomExportToken::query()
            ->where('room_id', $room->id)
            ->findOrFail($tokenId);

        $this->tokens->revoke($token, $request->user());

        return response()->json(status: 204);
    }

    private function roomOrFail(string $roomId): Room
    {
        return Room::query()
            ->whereNull('deleted_at')
            ->findOrFail($roomId);
    }

    private function assertManager(Room $room, User $user): void
    {
        $membership = RoomMember::query()
            ->where('room_id', $room->id)
            ->where('user_id', $user->id)
            ->whereNull('left_at')
            ->first();

        if (! $this->policy->isRoomAdmin($membership, $user)) {
            throw ApiException::roomForbidden();
        }
    }

    /**
     * @return array<string, mixed>
     */
    private function present(RoomExportToken $token, ?string $plainToken = null): array
    {
        $row = [
            'id' => $token->id,
            'room_id' => $token->room_id,
            'name' => $token->name,
            'token_last4' => $token->token_last4,
            'created_by' => $token->created_by,
            'expires_at' => $token->expires_at?->toIso8601String(),
            'last_used_at' => $token->last_used_at?->toIso8601String(),
            'revoked_at' => $token->revoked_at?->toIso8601String(),
            'created_at' => $token->created_at?->toIso8601String(),
        ];

        if ($plainToken !== null) {
            // The ONE moment the plaintext exists on the wire (API-249 only).
            $row['token'] = $plainToken;
        }

        return $row;
    }
}
