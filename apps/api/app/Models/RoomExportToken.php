<?php

namespace App\Models;

use App\Concerns\HasUlid;
use App\Models\Scopes\WorkspaceScope;
use Illuminate\Database\Eloquent\Model;
use Illuminate\Database\Eloquent\Relations\BelongsTo;
use Illuminate\Support\Carbon;

/**
 * FR-REXT / DEC-107 — a per-room READ-ONLY export credential for the machine
 * tier (`/api/v1/export/*`). The customer-facing use case is an external
 * summarizer that periodically sweeps a group room's messages for stakeholder
 * reports; it must never become a user, never gain a workspace header and
 * never read a room other than the one its token names.
 *
 * ==== WHY sha256 AND NOT DEC-062's ENCRYPTED SECRET ========================
 * The partner HMAC secret has to be recomputed into hash_hmac() per request,
 * so it must exist as key material (encrypted under APP_KEY). This token is
 * verified by EQUALITY — sha256(presented) is the lookup key itself — so the
 * digest at rest is strictly better than ciphertext: a DB dump without APP_KEY
 * is useless, and no decrypt step (or its APP_KEY-rotation failure mode)
 * exists on this path at all. Same family as AccessToken/ChatSession
 * `token_hash` (DEC-006). The plaintext exists exactly once — the issuance
 * response / Filament notification — `$hidden` keeps it off every serialization
 * and no field ever reads `token_hash` back out for display.
 *
 * DEC-070 applies verbatim: WorkspaceScope is protective on the member tier
 * (workspace.context has run) and INERT on the machine tier, where the token
 * lookup is the thing that establishes the workspace. Machine-tier code filters
 * workspace explicitly via the resolved workspace, never via the scope.
 *
 * Usage STATISTICS are not denormalised here on purpose: every successful
 * machine read writes one `room_export.messages_read` audit row (FR-REXT-005),
 * which is the source of truth — a per-request `use_count` column would be a
 * second, drift-prone copy of the same fact.
 *
 * @property string $id
 * @property string $workspace_id
 * @property string $room_id
 * @property string $name
 * @property string $token_hash
 * @property string $token_last4
 * @property ?string $created_by
 * @property ?Carbon $expires_at
 * @property ?Carbon $last_used_at
 * @property ?Carbon $revoked_at
 */
class RoomExportToken extends Model
{
    use HasUlid;

    /** 'rex_' + 64 lowercase hex = 68 chars, matching char(64) + prefix. Pattern-matchable for secret scanners. */
    public const TOKEN_PREFIX = 'rex_';

    protected static function booted(): void
    {
        static::addGlobalScope(WorkspaceScope::class);
    }

    protected $fillable = [
        'workspace_id',
        'room_id',
        'name',
        'token_hash',
        'token_last4',
        'created_by',
        'expires_at',
        'last_used_at',
        'revoked_at',
    ];

    protected $hidden = ['token_hash'];

    protected function casts(): array
    {
        return [
            'expires_at' => 'datetime',
            'last_used_at' => 'datetime',
            'revoked_at' => 'datetime',
        ];
    }

    /** Shown EXACTLY once, at issuance. 'rex_' + 64 hex. */
    public static function generateToken(): string
    {
        return self::TOKEN_PREFIX.bin2hex(random_bytes(32));
    }

    /** The at-rest and lookup form. Equalities, never MACs. */
    public static function hashToken(string $plainToken): string
    {
        return hash('sha256', $plainToken);
    }

    public function isRevoked(): bool
    {
        return $this->revoked_at !== null;
    }

    public function isExpired(): bool
    {
        return $this->expires_at !== null && $this->expires_at->lessThanOrEqualTo(now());
    }

    public function isActive(): bool
    {
        return ! $this->isRevoked() && ! $this->isExpired();
    }

    /**
     * MANDATORY graft 7 pattern — at most one last_used_at UPDATE per token per
     * minute. Read provenance beyond that lives in the audit rows.
     */
    public function touchLastUsedThrottled(): void
    {
        if ($this->last_used_at !== null && $this->last_used_at->greaterThan(now()->subMinute())) {
            return;
        }

        $this->forceFill(['last_used_at' => now()])->saveQuietly();
    }

    /** Masked display form for lists and the admin panel. Never the real token. */
    public function maskedToken(): string
    {
        return '****'.$this->token_last4;
    }

    public function workspace(): BelongsTo
    {
        return $this->belongsTo(Workspace::class);
    }

    public function room(): BelongsTo
    {
        return $this->belongsTo(Room::class);
    }

    public function createdBy(): BelongsTo
    {
        return $this->belongsTo(User::class, 'created_by');
    }

    /**
     * Machine-tier lookup helper. Deliberately withoutGlobalScopes(): the token
     * IS what establishes the workspace on the export tier, so no context
     * exists yet — saying so explicitly stops a future reader from assuming
     * the scope is protecting this line (same contract as
     * PublicChatApiKey::findActiveByKeyId, minus the revoked filter: the
     * middleware needs the row back to tell EXPIRED from INVALID without a
     * second query, and applies the checks itself).
     */
    public static function findByHash(string $tokenHash): ?self
    {
        return static::query()
            ->withoutGlobalScopes()
            ->where('token_hash', $tokenHash)
            ->first();
    }
}
