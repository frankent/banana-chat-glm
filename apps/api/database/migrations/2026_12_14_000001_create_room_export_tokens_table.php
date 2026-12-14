<?php

use Illuminate\Database\Migrations\Migration;
use Illuminate\Database\Schema\Blueprint;
use Illuminate\Support\Facades\Schema;

/**
 * FR-REXT — read-only room export tokens (DEC-107).
 *
 * A token is a per-ROOM bearer credential for the machine tier
 * (`GET /api/v1/export/rooms/{room}/messages`): the summarizer integration
 * holds it and can read exactly ONE room — the one it was issued for — and
 * nothing else. No user session, no workspace header, no membership.
 *
 * ==== HASHED, NOT ENCRYPTED — the DEC-062 contrast is deliberate ==========
 * The partner HMAC secret must be recomputed into hash_hmac() on every
 * request, so it is stored ENCRYPTED under APP_KEY (DEC-062). An export token
 * is verified by EQUALITY: sha256(presented) is looked up directly, so a
 * digest at rest is not just usable — it is strictly better. A DB dump without
 * APP_KEY yields nothing usable. Same reasoning as access/refresh tokens
 * (token_hash, DEC-006). The plaintext exists exactly once, in the issuance
 * response / Filament notification, and is never readable back.
 *
 * Revocation is a ROW UPDATE (revoked_at), never a delete — the audit trail
 * and the token's room provenance survive, same as FR-PCHAT-032.
 */
return new class extends Migration
{
    public function up(): void
    {
        Schema::create('room_export_tokens', function (Blueprint $table) {
            $table->ulid('id')->primary();
            $table->foreignUlid('workspace_id')->constrained('workspaces')->cascadeOnDelete();
            // The binding IS the scope: a token reads only this room (FR-REXT-003).
            // Hard-delete cascade only — room moderation is a SOFT delete, and the
            // read path answers 404 for deleted rooms before a token can matter.
            $table->foreignUlid('room_id')->constrained('rooms')->cascadeOnDelete();
            $table->string('name', 80);
            $table->char('token_hash', 64)->unique();  // sha256 hex of the plaintext; model $hidden
            $table->char('token_last4', 4);            // display only: '****abcd'
            $table->foreignUlid('created_by')->nullable()->constrained('users')->nullOnDelete();
            $table->timestampTz('expires_at')->nullable();   // NULL = no expiry
            $table->timestampTz('last_used_at')->nullable(); // written at most once/min/token
            $table->timestampTz('revoked_at')->nullable();
            $table->timestampsTz();

            $table->index(['room_id', 'revoked_at'], 'room_export_tokens_room_revoked_idx');
            $table->index(['workspace_id', 'created_at']);
        });
    }

    public function down(): void
    {
        Schema::dropIfExists('room_export_tokens');
    }
};
