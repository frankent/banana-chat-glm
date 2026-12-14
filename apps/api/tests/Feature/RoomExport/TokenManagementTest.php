<?php

use App\Enums\ActorType;
use App\Enums\RoomRole;
use App\Models\AuditLog;
use App\Models\Message;
use App\Models\Room;
use App\Models\RoomExportToken;
use App\Models\RoomMember;
use App\Models\User;
use App\Models\Workspace;
use Illuminate\Support\Facades\DB;
use Illuminate\Testing\TestResponse;

/**
 * FR-REXT-001/002/006, API-248..250 — the member tier: issue, list, revoke.
 *
 * §12.4 coverage in this file:
 *   TC-REXT-001 issue → 201, plaintext exactly once, sha256 at rest, audit row
 *   TC-REXT-002 issuance rights: room owner/admin + ws admin+ act; a plain
 *              room member cannot mint a read credential for their own room;
 *              a non-member of the workspace never reaches the policy (403 at
 *              workspace.context)
 *   TC-REXT-003 list is masked, newest first, revoked included
 *   TC-REXT-004 list right: plain member → 403 ROOM_FORBIDDEN
 *   TC-REXT-005 validation: name required/≤80, expires_at must be a future date
 *   TC-REXT-006 expires_at round-trips through the response
 *   TC-REXT-007 revoke → 204 + audit + the revoked token reads 401
 *   TC-REXT-008 revoke is idempotent — a retried DELETE does not double-audit
 *   TC-REXT-009 a token is revoked BY ROOM: another room's admin guessing the
 *              ULID in their own path gets 404
 *   TC-REXT-010 soft-deleted room → 404 on all three member routes
 *   TC-REXT-011 DM: both parties are RoomRole::Member, so issuance is a ws
 *              admin+ act — the plain DM member gets 403, the ws owner 201
 *   TC-REXT-012 the plaintext token never reaches audit_logs across the whole
 *              lifecycle (issue + revoke + a machine read)
 */
beforeEach(function () {
    $this->tony = User::factory()->create(['username' => 'tony']);
    $this->somchai = User::factory()->create(['username' => 'somchai']);
    $this->anna = User::factory()->create(['username' => 'anna']); // ws admin, NOT in the room
    $this->bob = User::factory()->create(['username' => 'bob']); // other workspace only

    $this->ws = Workspace::factory()->create(['slug' => 'acme']);
    $this->ws->members()->attach($this->tony->id, ['role' => 'owner']);
    $this->ws->members()->attach($this->somchai->id, ['role' => 'member']);
    $this->ws->members()->attach($this->anna->id, ['role' => 'admin']);

    $this->globex = Workspace::factory()->create(['slug' => 'globex']);
    $this->globex->members()->attach($this->bob->id, ['role' => 'owner']);

    $this->room = Room::query()->create([
        'workspace_id' => $this->ws->id,
        'type' => 'group',
        'name' => 'Engineering',
        'created_by' => $this->tony->id,
        'owner_id' => $this->tony->id,
        'member_count' => 2,
        'last_message_at' => now(),
    ]);

    // A second room of the SAME workspace — the mismatch/cross-room fixtures.
    $this->roomB = Room::query()->create([
        'workspace_id' => $this->ws->id,
        'type' => 'group',
        'name' => 'Design',
        'created_by' => $this->tony->id,
        'owner_id' => $this->tony->id,
        'member_count' => 1,
    ]);

    foreach ([$this->tony, $this->somchai] as $i => $user) {
        RoomMember::query()->create([
            'room_id' => $this->room->id,
            'user_id' => $user->id,
            'workspace_id' => $this->ws->id,
            'role' => $i === 0 ? RoomRole::Owner : RoomRole::Member,
            'added_by' => $this->tony->id,
        ]);
    }
});

if (! function_exists('rextIssue')) {
    /** POST the member-tier issuance route with a real user bearer + ws header. */
    function rextIssue($test, string $accessToken, Room $room, array $body = []): TestResponse
    {
        return $test->postJson("/api/v1/rooms/{$room->id}/export-tokens", $body, wsHeaders($accessToken, 'acme'));
    }
}

test('TC-REXT-001 issue → 201, plaintext shown once, sha256 at rest, one audit row', function () {
    [$tony, $accessToken] = loginAs($this->tony);

    $response = rextIssue($this, $accessToken, $this->room, ['name' => 'stakeholder summarizer']);

    $response->assertStatus(201)
        ->assertJsonPath('data.token.room_id', $this->room->id)
        ->assertJsonPath('data.token.name', 'stakeholder summarizer');

    $plain = (string) $response->json('data.token.token');
    expect($plain)->toMatch('/^rex_[0-9a-f]{64}$/');

    $row = RoomExportToken::query()->withoutGlobalScopes()->where('room_id', $this->room->id)->sole();

    // The at-rest form is the DIGEST (DEC-107) — equality lookup, no ciphertext.
    expect($row->token_hash)->toBe(hash('sha256', $plain))
        ->and($row->token_last4)->toBe(substr($plain, -4))
        ->and($row->workspace_id)->toBe($this->ws->id)
        ->and($row->created_by)->toBe($tony->id)
        ->and($row->expires_at)->toBeNull()
        ->and($row->revoked_at)->toBeNull();

    // Plaintext is NOT in the table — only the digest and the 4-char hint.
    $dump = json_encode(DB::table('room_export_tokens')->where('room_id', $this->room->id)->get());
    expect($dump)->not->toContain($plain)
        ->and($dump)->toContain(substr($plain, -4));

    // One audit row: actor, target, context — no plaintext, no digest.
    $audit = AuditLog::query()->where('action', 'room_export.token_issued')->sole();
    expect($audit->actor_id)->toBe($tony->id)
        ->and($audit->actor_type)->toBe(ActorType::User)
        ->and($audit->target_type)->toBe('room_export_token')
        ->and($audit->target_id)->toBe($row->id)
        ->and($audit->workspace_id)->toBe($this->ws->id)
        ->and($audit->context['name'])->toBe('stakeholder summarizer')
        ->and($audit->context['room_id'])->toBe($this->room->id)
        ->and($audit->context['expires_at'])->toBeNull()
        ->and($audit->toJson())->not->toContain($plain);
});

test('TC-REXT-002 issuance rights — room owner/admin + ws admin act; plain member cannot', function () {
    [, $tonyTok] = loginAs($this->tony); // room owner
    [, $somchaiTok] = loginAs($this->somchai); // room MEMBER, ws member
    [, $annaTok] = loginAs($this->anna); // ws admin, not in the room
    [, $bobTok] = loginAs($this->bob); // globex only — acme header must die at workspace.context

    // Room owner → 201.
    rextIssue($this, $tonyTok, $this->room, ['name' => 'by owner'])->assertStatus(201);

    // Plain room member → 403 ROOM_FORBIDDEN (issuance is administration).
    rextIssue($this, $somchaiTok, $this->room, ['name' => 'by member'])
        ->assertStatus(403)
        ->assertJsonPath('error.code', 'ROOM_FORBIDDEN');

    // Promote somchai to room ADMIN → 201.
    RoomMember::query()
        ->where('room_id', $this->room->id)
        ->where('user_id', $this->somchai->id)
        ->update(['role' => RoomRole::Admin->value]);

    rextIssue($this, $somchaiTok, $this->room, ['name' => 'by room admin'])->assertStatus(201);

    // WS admin without any room membership → 201 (outranks any room role).
    rextIssue($this, $annaTok, $this->room, ['name' => 'by ws admin'])->assertStatus(201);

    // Foreign-workspace user with the acme header → 403 at workspace.context,
    // never reaches the policy.
    rextIssue($this, $bobTok, $this->room, ['name' => 'x'])
        ->assertStatus(403)
        ->assertJsonPath('error.code', 'WS_FORBIDDEN');
});

test('TC-REXT-003 list is masked, newest first, revoked included', function () {
    [, $accessToken] = loginAs($this->tony);

    $first = rextIssue($this, $accessToken, $this->room, ['name' => 'first']);
    $second = rextIssue($this, $accessToken, $this->room, ['name' => 'second']);
    $firstId = (string) $first->json('data.token.id');
    $firstPlain = (string) $first->json('data.token.token');

    $this->deleteJson("/api/v1/rooms/{$this->room->id}/export-tokens/{$firstId}", [], wsHeaders($accessToken, 'acme'))
        ->assertStatus(204);

    $response = $this->getJson("/api/v1/rooms/{$this->room->id}/export-tokens", wsHeaders($accessToken, 'acme'));

    $response->assertStatus(200)->assertJsonCount(2, 'data.tokens');

    // Newest first: 'second' above the revoked 'first'.
    expect($response->json('data.tokens.0.name'))->toBe('second')
        ->and($response->json('data.tokens.1.name'))->toBe('first')
        ->and($response->json('data.tokens.1.revoked_at'))->not->toBeNull();

    // MASKED everywhere: no plaintext key on any row, the hint is a last4 of
    // one of the two issued tokens, and the list response as a whole never
    // contains either plaintext.
    $plains = [$firstPlain, (string) $second->json('data.token.token')];
    $hints = array_map(fn (string $p): string => substr($p, -4), $plains);

    foreach ($response->json('data.tokens') as $token) {
        expect($token)->not->toHaveKey('token')
            ->and(in_array($token['token_last4'], $hints, true))->toBeTrue();
    }

    expect($response->getContent())->not->toContain($firstPlain)
        ->and($response->getContent())->not->toContain($plains[1]);

    // Other room's tokens never appear.
    $roomBToken = rextIssue($this, $accessToken, $this->roomB, ['name' => 'design']);
    $this->getJson("/api/v1/rooms/{$this->room->id}/export-tokens", wsHeaders($accessToken, 'acme'))
        ->assertJsonCount(2, 'data.tokens');
    expect($roomBToken->json('data.token.room_id'))->toBe($this->roomB->id);
});

test('TC-REXT-004 list right — a plain room member gets 403', function () {
    [, $accessToken] = loginAs($this->tony);
    rextIssue($this, $accessToken, $this->room, ['name' => 'x'])->assertStatus(201);

    [, $somchaiTok] = loginAs($this->somchai);

    $this->getJson("/api/v1/rooms/{$this->room->id}/export-tokens", wsHeaders($somchaiTok, 'acme'))
        ->assertStatus(403)
        ->assertJsonPath('error.code', 'ROOM_FORBIDDEN');
});

test('TC-REXT-005 validation — name required/≤80, expires_at must be future', function () {
    [, $accessToken] = loginAs($this->tony);

    rextIssue($this, $accessToken, $this->room, [])->assertStatus(422)->assertJsonPath('error.code', 'VALIDATION_FAILED');
    rextIssue($this, $accessToken, $this->room, ['name' => str_repeat('x', 81)])->assertStatus(422);
    rextIssue($this, $accessToken, $this->room, ['name' => 'past', 'expires_at' => now()->subDay()->toIso8601String()])->assertStatus(422);
    rextIssue($this, $accessToken, $this->room, ['name' => 'garbage', 'expires_at' => 'tomorrow-ish'])->assertStatus(422);

    // Soft-deleted room → 404 NOT_FOUND before the policy ever runs.
    $dead = Room::query()->create([
        'workspace_id' => $this->ws->id,
        'type' => 'group',
        'name' => 'Dead',
        'created_by' => $this->tony->id,
        'owner_id' => $this->tony->id,
        'member_count' => 0,
    ]);
    $dead->forceFill(['deleted_at' => now()])->saveQuietly();

    rextIssue($this, $accessToken, $dead, ['name' => 'x'])
        ->assertStatus(404)
        ->assertJsonPath('error.code', 'NOT_FOUND');
});

test('TC-REXT-006 expires_at round-trips through the issuance response', function () {
    [, $accessToken] = loginAs($this->tony);

    $expiresAt = now()->addDays(30)->startOfSecond();

    rextIssue($this, $accessToken, $this->room, ['name' => 'timed', 'expires_at' => $expiresAt->toIso8601String()])
        ->assertStatus(201)
        ->assertJsonPath('data.token.expires_at', $expiresAt->toIso8601String());

    $row = RoomExportToken::query()->withoutGlobalScopes()->where('name', 'timed')->sole();
    expect($row->expires_at?->toIso8601String())->toBe($expiresAt->toIso8601String());
});

test('TC-REXT-007 revoke → 204, audit row, and the token reads 401 from then on', function () {
    [, $accessToken] = loginAs($this->tony);

    $issue = rextIssue($this, $accessToken, $this->room, ['name' => 'doomed']);
    $plain = (string) $issue->json('data.token.token');
    $tokenId = (string) $issue->json('data.token.id');

    // Prove it reads first.
    $this->getJson("/api/v1/export/rooms/{$this->room->id}/messages", ['Authorization' => "Bearer {$plain}"])
        ->assertStatus(200);

    $this->deleteJson("/api/v1/rooms/{$this->room->id}/export-tokens/{$tokenId}", [], wsHeaders($accessToken, 'acme'))
        ->assertStatus(204);

    expect(RoomExportToken::query()->withoutGlobalScopes()->whereKey($tokenId)->sole()->isRevoked())->toBeTrue();

    $audit = AuditLog::query()->where('action', 'room_export.token_revoked')->sole();
    expect($audit->actor_id)->toBe($this->tony->id)
        ->and($audit->target_id)->toBe($tokenId)
        ->and($audit->context['room_id'])->toBe($this->room->id);

    // Revoked → 401 REXT_TOKEN_INVALID (same code as unknown: no oracle).
    $this->getJson("/api/v1/export/rooms/{$this->room->id}/messages", ['Authorization' => "Bearer {$plain}"])
        ->assertStatus(401)
        ->assertJsonPath('error.code', 'REXT_TOKEN_INVALID');
});

test('TC-REXT-008 revoke is idempotent — a retried DELETE does not double-audit', function () {
    [, $accessToken] = loginAs($this->tony);

    $issue = rextIssue($this, $accessToken, $this->room, ['name' => 'retry-me']);
    $tokenId = (string) $issue->json('data.token.id');

    $this->deleteJson("/api/v1/rooms/{$this->room->id}/export-tokens/{$tokenId}", [], wsHeaders($accessToken, 'acme'))->assertStatus(204);
    $this->deleteJson("/api/v1/rooms/{$this->room->id}/export-tokens/{$tokenId}", [], wsHeaders($accessToken, 'acme'))->assertStatus(204);

    expect(AuditLog::query()->where('action', 'room_export.token_revoked')->count())->toBe(1);
});

test('TC-REXT-009 a token is revoked BY ROOM — another room\'s path 404s', function () {
    [, $accessToken] = loginAs($this->tony);

    $issue = rextIssue($this, $accessToken, $this->room, ['name' => 'engineering']);
    $tokenId = (string) $issue->json('data.token.id');

    // Room A's admin cannot reach room B's token through A's path…
    $this->deleteJson("/api/v1/rooms/{$this->roomB->id}/export-tokens/{$tokenId}", [], wsHeaders($accessToken, 'acme'))
        ->assertStatus(404)
        ->assertJsonPath('error.code', 'NOT_FOUND');

    expect(RoomExportToken::query()->withoutGlobalScopes()->whereKey($tokenId)->sole()->isRevoked())->toBeFalse();

    // …and the listing of B never shows A's token.
    $this->getJson("/api/v1/rooms/{$this->roomB->id}/export-tokens", wsHeaders($accessToken, 'acme'))
        ->assertJsonCount(0, 'data.tokens');
});

test('TC-REXT-010 soft-deleted room → 404 on issue, list and revoke', function () {
    [, $accessToken] = loginAs($this->tony);

    $issue = rextIssue($this, $accessToken, $this->room, ['name' => 'before-delete']);
    $tokenId = (string) $issue->json('data.token.id');

    $this->room->forceFill(['deleted_at' => now()])->saveQuietly();

    rextIssue($this, $accessToken, $this->room, ['name' => 'after-delete'])->assertStatus(404);
    $this->getJson("/api/v1/rooms/{$this->room->id}/export-tokens", wsHeaders($accessToken, 'acme'))->assertStatus(404);
    $this->deleteJson("/api/v1/rooms/{$this->room->id}/export-tokens/{$tokenId}", [], wsHeaders($accessToken, 'acme'))->assertStatus(404);

    // The token row SURVIVES the soft delete (moderation is soft; purge is the
    // hard-delete cascade) but the machine tier 404s on the room before a
    // token can ever matter again.
    expect(RoomExportToken::query()->withoutGlobalScopes()->whereKey($tokenId)->exists())->toBeTrue();
});

test('TC-REXT-011 DM issuance is a ws admin+ act — both DM parties are equal members', function () {
    $dm = Room::query()->create([
        'workspace_id' => $this->ws->id,
        'type' => 'dm',
        'name' => null,
        'dm_key' => bin2hex(random_bytes(16)),
        'created_by' => $this->tony->id,
        'owner_id' => null,
        'member_count' => 2,
    ]);

    foreach ([$this->tony, $this->somchai] as $user) {
        RoomMember::query()->create([
            'room_id' => $dm->id,
            'user_id' => $user->id,
            'workspace_id' => $this->ws->id,
            'role' => RoomRole::Member, // DM: both parties equal (insertDm)
            'added_by' => $this->tony->id,
        ]);
    }

    // Plain DM member → 403: isRoomAdmin falls through to the ws check.
    [, $somchaiTok] = loginAs($this->somchai);
    rextIssue($this, $somchaiTok, $dm, ['name' => 'dm leak'])->assertStatus(403);

    // WS owner → 201, and the machine tier reads the DM.
    [, $tonyTok] = loginAs($this->tony);
    $issue = rextIssue($this, $tonyTok, $dm, ['name' => 'dm report']);
    $issue->assertStatus(201);

    Message::factory()->create([
        'room_id' => $dm->id,
        'sender_id' => $this->somchai->id,
        'seq' => 1,
        'body' => 'dm content',
    ]);

    $this->getJson("/api/v1/export/rooms/{$dm->id}/messages", [
        'Authorization' => 'Bearer '.$issue->json('data.token.token'),
    ])
        ->assertStatus(200)
        ->assertJsonPath('data.room.type', 'dm')
        ->assertJsonPath('data.messages.0.body', 'dm content');
});

test('TC-REXT-012 the plaintext token never reaches audit_logs across the lifecycle', function () {
    [, $accessToken] = loginAs($this->tony);

    $issue = rextIssue($this, $accessToken, $this->room, ['name' => 'lifecycle']);
    $plain = (string) $issue->json('data.token.token');
    $tokenId = (string) $issue->json('data.token.id');

    $this->getJson("/api/v1/export/rooms/{$this->room->id}/messages", ['Authorization' => "Bearer {$plain}"])
        ->assertStatus(200);

    $this->deleteJson("/api/v1/rooms/{$this->room->id}/export-tokens/{$tokenId}", [], wsHeaders($accessToken, 'acme'))
        ->assertStatus(204);

    // Three audit rows exist (issued + read + revoked); not one of them carries
    // the plaintext, its digest, or the hash column value. Filtered by target
    // type so loginAs's own auth.login row cannot pollute the count.
    $audit = AuditLog::query()->where('target_type', 'room_export_token')->get();
    expect($audit->count())->toBe(3)
        ->and($audit->pluck('action')->sort()->values()->all())->toBe([
            'room_export.messages_read',
            'room_export.token_issued',
            'room_export.token_revoked',
        ])
        ->and($audit->toJson())->not->toContain($plain)
        ->and($audit->toJson())->not->toContain(hash('sha256', $plain));
});
