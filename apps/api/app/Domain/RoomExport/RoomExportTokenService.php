<?php

namespace App\Domain\RoomExport;

use App\Models\Room;
use App\Models\RoomExportToken;
use App\Models\User;
use App\Services\AuditLogger;
use Illuminate\Support\Carbon;

/**
 * FR-REXT-001/002/006 — export token issuance, revocation and the audit rows
 * around both.
 *
 * Consumed by the member-tier controller (API-248..250, room admin+ acts on a
 * room they manage) and by the Filament admin resource (system admin, cross
 * workspace). There is deliberately NO HTTP route of its own: issuing a
 * credential is always an act by a person, never by a token holder.
 *
 * ==== THE PLAINTEXT TOKEN — RETURNED EXACTLY ONCE ==========================
 * issue() is the only place the plaintext exists. It goes straight into the
 * issuance response (member tier) or the one-time Filament notification and
 * is never persisted in plaintext, never logged, never put in an audit
 * context, never round-tripped through any endpoint. At rest only
 * sha256(token) is stored (DEC-107 — equality lookup, so a digest beats the
 * DEC-062 ciphertext), and no field ever reads it back. A holder who loses
 * the token revokes and reissues; there is no rotation shortcut because the
 * plaintext is unrecoverable by design.
 *
 * Revocation is a ROW UPDATE, never a delete, so the audit trail and the
 * room provenance survive (FR-PCHAT-032 precedent). Every subsequent
 * machine-tier request with a revoked token gets 401 REXT_TOKEN_INVALID.
 */
class RoomExportTokenService
{
    public function __construct(
        private readonly AuditLogger $audit,
    ) {}

    /**
     * @return array{token: RoomExportToken, plain_token: string}
     */
    public function issue(Room $room, string $name, ?User $actor = null, ?Carbon $expiresAt = null): array
    {
        $plain = RoomExportToken::generateToken();

        $token = RoomExportToken::withoutGlobalScopes()->create([
            'workspace_id' => $room->workspace_id,
            'room_id' => $room->id,
            'name' => mb_substr(trim($name), 0, 80),
            'token_hash' => RoomExportToken::hashToken($plain),
            'token_last4' => substr($plain, -4),
            'created_by' => $actor?->id,
            'expires_at' => $expiresAt,
        ]);

        // Token ULID + name only. Never the plaintext, never the hash (the hash
        // is a lookup key — logging it would put a usable-for-enumeration
        // artifact next to the row id).
        $this->audit->log('room_export.token_issued', $actor, 'room_export_token', $token->id, [
            'name' => $token->name,
            'room_id' => $room->id,
            'expires_at' => $expiresAt?->toIso8601String(),
        ], $room->workspace_id);

        return ['token' => $token, 'plain_token' => $plain];
    }

    /**
     * FR-REXT-006 — idempotent: revoking an already-revoked token is a no-op
     * with no second audit row, so a retried DELETE cannot double-count.
     */
    public function revoke(RoomExportToken $token, ?User $actor = null): RoomExportToken
    {
        if ($token->isRevoked()) {
            return $token;
        }

        $token->forceFill(['revoked_at' => now()])->save();

        $this->audit->log('room_export.token_revoked', $actor, 'room_export_token', $token->id, [
            'room_id' => $token->room_id,
        ], $token->workspace_id);

        return $token;
    }
}
