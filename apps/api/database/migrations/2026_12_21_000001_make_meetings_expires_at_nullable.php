<?php

use Illuminate\Database\Migrations\Migration;
use Illuminate\Support\Facades\DB;

/**
 * FR-MEET-001 / DEC-112 — permanent public meeting links. `expires_at` NULL
 * means "never expires" (standing rooms); no boolean column, no sentinel date.
 *
 * Raw DDL, not ->change(): dropping NOT NULL is catalog-only on PG 11+ and
 * restates no other modifiers (same reasoning as
 * 2026_09_16_000004_add_public_chat_partition_to_attachments.php).
 */
return new class extends Migration
{
    public function up(): void
    {
        DB::statement('ALTER TABLE meetings ALTER COLUMN expires_at DROP NOT NULL');
    }

    public function down(): void
    {
        // Deliberately NOT destructive: if permanent rows exist this fails
        // loudly rather than expiring a standing room to make the rollback fit.
        DB::statement('ALTER TABLE meetings ALTER COLUMN expires_at SET NOT NULL');
    }
};
