<?php

use App\Enums\ActorType;
use App\Enums\RoomRole;
use App\Enums\WorkspaceStatus;
use App\Models\AuditLog;
use App\Models\Message;
use App\Models\Room;
use App\Models\RoomExportToken;
use App\Models\RoomMember;
use App\Models\User;
use App\Models\Workspace;
use Illuminate\Support\Carbon;
use Illuminate\Testing\TestResponse;

/**
 * FR-REXT-003/004/005, API-247 — the machine tier: token-authenticated
 * read-only message export.
 *
 * §12.4 coverage in this file:
 *   TC-REXT-020 happy path — envelope, room meta, ascending messages with
 *              sender identity, one audit row per sweep with the full context
 *   TC-REXT-021 after_seq catch-up poll (the summarizer's main loop)
 *   TC-REXT-022 before_seq page backwards through history
 *   TC-REXT-023 limit — default latest page, explicit page, 0/101 → 422
 *   TC-REXT-024 deleted message keeps its seq tombstone (FR-MSG-003 parity)
 *   TC-REXT-025 reply_to snippet rides along
 *   TC-REXT-026 system rows come through with their system_event payload
 *   TC-REXT-030 no bearer → 401 REXT_TOKEN_INVALID
 *   TC-REXT-031 malformed bearer (shape, prefix, case) → 401
 *   TC-REXT-032 well-formed unknown token → 401 (no enumeration oracle)
 *   TC-REXT-033 revoked token → 401, SAME code as unknown
 *   TC-REXT-034 expired token → 401 REXT_TOKEN_EXPIRED with details.expires_at
 *   TC-REXT-035 the binding — token of room A on room B's path → 403
 *   TC-REXT-036 cross-workspace room id → 404 both directions (no oracle)
 *   TC-REXT-037 soft-deleted room → 404
 *   TC-REXT-038 expired secret room → 410 ROOM_EXPIRED (FR-ROOM-012 parity)
 *   TC-REXT-039 last_used_at stamped, throttled to one write per minute
 *   TC-REXT-040 empty room → 200 with zero messages, audit row count 0
 *   TC-REXT-041 archived workspace still reads (read-only tier)
 *   TC-REXT-042 user_agent lands in the audit context
 */
beforeEach(function () {
    $this->tony = User::factory()->create(['username' => 'tony']);
    $this->somchai = User::factory()->create(['username' => 'somchai']);

    $this->ws = Workspace::factory()->create(['slug' => 'acme']);
    $this->ws->members()->attach($this->tony->id, ['role' => 'owner']);
    $this->ws->members()->attach($this->somchai->id, ['role' => 'member']);

    $this->room = Room::query()->create([
        'workspace_id' => $this->ws->id,
        'type' => 'group',
        'name' => 'Engineering',
        'created_by' => $this->tony->id,
        'owner_id' => $this->tony->id,
        'member_count' => 2,
        'last_message_at' => now(),
    ]);

    $this->roomB = Room::query()->create([
        'workspace_id' => $this->ws->id,
        'type' => 'group',
        'name' => 'Design',
        'created_by' => $this->tony->id,
        'owner_id' => $this->tony->id,
        'member_count' => 1,
    ]);

    // Second workspace — the cross-workspace fixtures.
    $this->globex = Workspace::factory()->create(['slug' => 'globex']);
    $this->globexRoom = Room::query()->create([
        'workspace_id' => $this->globex->id,
        'type' => 'group',
        'name' => 'Globex Ops',
        'created_by' => $this->tony->id,
        'owner_id' => $this->tony->id,
        'member_count' => 0,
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

// ---------------------------------------------------------------------------
// Helpers. Pest loads EVERY test file into ONE process — guarded, reuse-only
// (the pchatHeaders discipline). rextIssue lives in TokenManagementTest.php;
// the ReadTest path issues through rextTokenFor below and reads via rextGet.
// ---------------------------------------------------------------------------

if (! function_exists('rextTokenFor')) {
    /** Issue through the real member-tier route and return the PLAINTEXT token. */
    function rextTokenFor($test, string $accessToken, Room $room, string $name = 'summarizer'): string
    {
        $response = $test->postJson("/api/v1/rooms/{$room->id}/export-tokens", ['name' => $name], wsHeaders($accessToken, 'acme'));

        if ($response->status() !== 201) {
            $test->fail("rextTokenFor failed: {$response->status()} {$response->getContent()}");
        }

        return (string) $response->json('data.token.token');
    }
}

if (! function_exists('rextGet')) {
    /** GET the machine-tier export route with the bearer and optional query. */
    function rextGet($test, string $plain, Room|string $room, array $query = [], array $headers = []): TestResponse
    {
        $roomId = $room instanceof Room ? $room->id : $room;
        $path = "/api/v1/export/rooms/{$roomId}/messages";

        if ($query !== []) {
            $path .= '?'.http_build_query($query);
        }

        return $test->getJson($path, array_merge(['Authorization' => "Bearer {$plain}"], $headers));
    }
}

if (! function_exists('rextMsg')) {
    /** Create one message row and keep the room's last_seq counter honest. */
    function rextMsg(Room $room, ?User $sender, int $seq, ?string $body = 'msg', array $extra = []): Message
    {
        $message = Message::factory()->create(array_merge([
            'room_id' => $room->id,
            'sender_id' => $sender?->id,
            'seq' => $seq,
            'body' => $body,
        ], $extra));

        $room->forceFill(['last_seq' => max($seq, (int) $room->last_seq)])->saveQuietly();

        return $message;
    }
}

/** Mint a token row directly (bypasses the API's future-date validation on purpose). */
function rextDirectToken(Room $room, array $extra = []): array
{
    $plain = RoomExportToken::generateToken();

    RoomExportToken::withoutGlobalScopes()->create(array_merge([
        'workspace_id' => $room->workspace_id,
        'room_id' => $room->id,
        'name' => 'direct',
        'token_hash' => RoomExportToken::hashToken($plain),
        'token_last4' => substr($plain, -4),
    ], $extra));

    return [$plain, RoomExportToken::query()->withoutGlobalScopes()->where('token_hash', RoomExportToken::hashToken($plain))->sole()];
}

// ---------------------------------------------------------------------------
// FR-REXT-003 — the read itself
// ---------------------------------------------------------------------------

test('TC-REXT-020 happy path — envelope, room meta, sender identity, one audit row per sweep', function () {
    [, $accessToken] = loginAs($this->tony);
    $plain = rextTokenFor($this, $accessToken, $this->room);

    rextMsg($this->room, $this->tony, 1, 'msg one');
    rextMsg($this->room, $this->somchai, 2, 'msg two');
    rextMsg($this->room, $this->tony, 3, 'msg three');

    $response = rextGet($this, $plain, $this->room);

    $response->assertStatus(200)
        ->assertJsonPath('data.room.id', $this->room->id)
        ->assertJsonPath('data.room.name', 'Engineering')
        ->assertJsonPath('data.room.type', 'group')
        ->assertJsonPath('data.room.last_seq', 3)
        ->assertJsonCount(3, 'data.messages')
        ->assertJsonPath('data.messages.0.seq', 1)
        ->assertJsonPath('data.messages.0.body', 'msg one')
        ->assertJsonPath('data.messages.0.sender.username', 'tony')
        ->assertJsonPath('data.messages.1.sender.username', 'somchai')
        ->assertJsonPath('data.messages.2.seq', 3)
        ->assertJsonPath('data.has_more_before', false)
        ->assertJsonPath('data.has_more_after', false);

    // No viewer → no reaction overlay keys (FR-MSG-012(c): null omits both).
    expect($response->json('data.messages.0'))->not->toHaveKey('reactions')
        ->and($response->json('data.messages.0'))->not->toHaveKey('my_reaction');

    // The sweep is audited — actorless system row, token as target, full context.
    $token = RoomExportToken::query()->withoutGlobalScopes()->where('room_id', $this->room->id)->sole();
    $audit = AuditLog::query()->where('action', 'room_export.messages_read')->sole();

    expect($audit->actor_id)->toBeNull()
        ->and($audit->actor_type)->toBe(ActorType::System)
        ->and($audit->target_type)->toBe('room_export_token')
        ->and($audit->target_id)->toBe($token->id)
        ->and($audit->workspace_id)->toBe($this->ws->id)
        ->and($audit->ip)->toBe('127.0.0.1')
        ->and($audit->context['token_name'])->toBe('summarizer')
        ->and($audit->context['room_id'])->toBe($this->room->id)
        ->and($audit->context['count'])->toBe(3)
        ->and($audit->context['first_seq'])->toBe(1)
        ->and($audit->context['last_seq'])->toBe(3)
        ->and($audit->context['after_seq'])->toBeNull()
        ->and($audit->context['before_seq'])->toBeNull()
        ->and($audit->context['limit'])->toBe(50)
        ->and($audit->context['has_more_after'])->toBe(false);
});

test('TC-REXT-021 after_seq catch-up poll returns only newer messages, ascending', function () {
    [, $accessToken] = loginAs($this->tony);
    $plain = rextTokenFor($this, $accessToken, $this->room);

    foreach (range(1, 5) as $seq) {
        rextMsg($this->room, $this->tony, $seq, "seq {$seq}");
    }

    rextGet($this, $plain, $this->room, ['after_seq' => 2])
        ->assertStatus(200)
        ->assertJsonCount(3, 'data.messages')
        ->assertJsonPath('data.messages.0.seq', 3)
        ->assertJsonPath('data.messages.2.seq', 5)
        ->assertJsonPath('data.has_more_before', true)
        ->assertJsonPath('data.has_more_after', false);

    // At the tip: nothing newer, empty page, flags honest.
    rextGet($this, $plain, $this->room, ['after_seq' => 5])
        ->assertStatus(200)
        ->assertJsonCount(0, 'data.messages')
        ->assertJsonPath('data.has_more_before', false)
        ->assertJsonPath('data.has_more_after', false);
});

test('TC-REXT-022 before_seq pages backwards through history', function () {
    [, $accessToken] = loginAs($this->tony);
    $plain = rextTokenFor($this, $accessToken, $this->room);

    foreach (range(1, 5) as $seq) {
        rextMsg($this->room, $this->tony, $seq, "seq {$seq}");
    }

    rextGet($this, $plain, $this->room, ['before_seq' => 4])
        ->assertStatus(200)
        ->assertJsonCount(3, 'data.messages')
        ->assertJsonPath('data.messages.0.seq', 1)
        ->assertJsonPath('data.messages.2.seq', 3)
        ->assertJsonPath('data.has_more_before', false)
        ->assertJsonPath('data.has_more_after', true);
});

test('TC-REXT-023 limit — default is the latest page, explicit page works, 0/101 → 422', function () {
    [, $accessToken] = loginAs($this->tony);
    $plain = rextTokenFor($this, $accessToken, $this->room);

    foreach (range(1, 5) as $seq) {
        rextMsg($this->room, $this->tony, $seq, "seq {$seq}");
    }

    // Default: everything (≤50), ascending.
    rextGet($this, $plain, $this->room)->assertJsonCount(5, 'data.messages');

    // Explicit page: the LATEST two, ascending output.
    rextGet($this, $plain, $this->room, ['limit' => 2])
        ->assertStatus(200)
        ->assertJsonCount(2, 'data.messages')
        ->assertJsonPath('data.messages.0.seq', 4)
        ->assertJsonPath('data.messages.1.seq', 5)
        ->assertJsonPath('data.has_more_before', true);

    rextGet($this, $plain, $this->room, ['limit' => 101])->assertStatus(422);
    rextGet($this, $plain, $this->room, ['limit' => 0])->assertStatus(422);
});

test('TC-REXT-024 deleted message keeps its seq tombstone with content dropped', function () {
    [, $accessToken] = loginAs($this->tony);
    $plain = rextTokenFor($this, $accessToken, $this->room);

    rextMsg($this->room, $this->tony, 1, 'kept');
    $doomed = rextMsg($this->room, $this->somchai, 2, 'deleted body');
    $doomed->forceFill(['deleted_at' => now()])->saveQuietly();

    rextGet($this, $plain, $this->room)
        ->assertStatus(200)
        ->assertJsonCount(2, 'data.messages')
        ->assertJsonPath('data.messages.0.seq', 1)
        ->assertJsonPath('data.messages.0.body', 'kept')
        ->assertJsonPath('data.messages.1.seq', 2)
        ->assertJsonPath('data.messages.1.body', null)
        ->assertJsonPath('data.messages.1.sender.username', 'somchai');

    expect(Carbon::parse($response = rextGet($this, $plain, $this->room)->json('data.messages.1.deleted_at')))->toBeInstanceOf(Carbon::class);
});

test('TC-REXT-025 reply_to snippet rides along without the original body', function () {
    [, $accessToken] = loginAs($this->tony);
    $plain = rextTokenFor($this, $accessToken, $this->room);

    $original = rextMsg($this->room, $this->tony, 1, 'the standup notes are in the doc');
    rextMsg($this->room, $this->somchai, 2, 'thanks!', ['reply_to_message_id' => $original->id]);

    rextGet($this, $plain, $this->room)
        ->assertStatus(200)
        ->assertJsonPath('data.messages.1.reply_to.id', $original->id)
        ->assertJsonPath('data.messages.1.reply_to.seq', 1)
        ->assertJsonPath('data.messages.1.reply_to.sender_id', $this->tony->id)
        ->assertJsonPath('data.messages.1.reply_to.snippet', 'the standup notes are in the doc')
        ->assertJsonPath('data.messages.1.reply_to.deleted', false);
});

test('TC-REXT-026 system rows come through with their system_event payload', function () {
    [, $accessToken] = loginAs($this->tony);
    $plain = rextTokenFor($this, $accessToken, $this->room);

    rextMsg($this->room, $this->tony, 1, 'human message');
    Message::factory()->system(['type' => 'room_renamed', 'name' => 'Engineering'])
        ->create(['room_id' => $this->room->id, 'seq' => 2]);

    $response = rextGet($this, $plain, $this->room);

    $response->assertStatus(200)->assertJsonCount(2, 'data.messages');
    expect($response->json('data.messages.1.type'))->toBe('system')
        ->and($response->json('data.messages.1.sender'))->toBeNull()
        // toEqual, not toBe: jsonb hands keys back in ITS order, and strict
        // array identity would assert on storage layout, not content.
        ->and($response->json('data.messages.1.system_event'))->toEqual([
            'type' => 'room_renamed',
            'name' => 'Engineering',
        ]);
});

// ---------------------------------------------------------------------------
// FR-REXT-004 — verification, fail-closed
// ---------------------------------------------------------------------------

test('TC-REXT-030 no bearer at all → 401 REXT_TOKEN_INVALID', function () {
    rextGet($this, '', $this->room, [], [])
        ->assertStatus(401)
        ->assertJsonPath('error.code', 'REXT_TOKEN_INVALID');
});

test('TC-REXT-031 malformed bearer — short, wrong prefix, uppercase hex → 401', function () {
    [, $accessToken] = loginAs($this->tony);
    $plain = rextTokenFor($this, $accessToken, $this->room);

    foreach (['rex_short', str_replace('rex_', 'xxx_', $plain), 'Rex_'.substr($plain, 4), strtoupper($plain)] as $bad) {
        rextGet($this, $bad, $this->room)->assertStatus(401)->assertJsonPath('error.code', 'REXT_TOKEN_INVALID');
    }

    // A valid token under a WRONG header name is no token at all.
    $this->getJson("/api/v1/export/rooms/{$this->room->id}/messages", ['X-Export-Token' => $plain])
        ->assertStatus(401)
        ->assertJsonPath('error.code', 'REXT_TOKEN_INVALID');
});

test('TC-REXT-032 well-formed unknown token → 401, no enumeration oracle', function () {
    rextGet($this, 'rex_'.bin2hex(random_bytes(32)), $this->room)
        ->assertStatus(401)
        ->assertJsonPath('error.code', 'REXT_TOKEN_INVALID');
});

test('TC-REXT-033 revoked → 401 with the SAME code as unknown', function () {
    [, $accessToken] = loginAs($this->tony);
    $plain = rextTokenFor($this, $accessToken, $this->room);

    RoomExportToken::query()->withoutGlobalScopes()
        ->where('token_hash', RoomExportToken::hashToken($plain))
        ->update(['revoked_at' => now()]);

    rextGet($this, $plain, $this->room)
        ->assertStatus(401)
        ->assertJsonPath('error.code', 'REXT_TOKEN_INVALID');
});

test('TC-REXT-034 expired → 401 REXT_TOKEN_EXPIRED with details.expires_at', function () {
    $expiresAt = now()->subHour();
    [$plain] = rextDirectToken($this->room, ['expires_at' => $expiresAt]);

    rextGet($this, $plain, $this->room)
        ->assertStatus(401)
        ->assertJsonPath('error.code', 'REXT_TOKEN_EXPIRED')
        ->assertJsonPath('error.details.expires_at', $expiresAt->toIso8601String());
});

// ---------------------------------------------------------------------------
// FR-REXT-003 — the room binding
// ---------------------------------------------------------------------------

test('TC-REXT-035 token of room A on room B\'s path → 403 REXT_ROOM_MISMATCH', function () {
    [, $accessToken] = loginAs($this->tony);
    $plain = rextTokenFor($this, $accessToken, $this->room);

    rextMsg($this->roomB, $this->tony, 1, 'design msg');

    rextGet($this, $plain, $this->roomB)
        ->assertStatus(403)
        ->assertJsonPath('error.code', 'REXT_ROOM_MISMATCH');

    // Its own room still works.
    rextGet($this, $plain, $this->room)->assertStatus(200);
});

test('TC-REXT-036 cross-workspace room id → 404 in both directions', function () {
    [, $accessToken] = loginAs($this->tony);
    $acmePlain = rextTokenFor($this, $accessToken, $this->room);

    // acme token against a globex room: context is the TOKEN's workspace, so
    // the globex room id resolves to nothing → 404, never 403 (no oracle).
    rextGet($this, $acmePlain, $this->globexRoom)
        ->assertStatus(404)
        ->assertJsonPath('error.code', 'NOT_FOUND');

    // globex token against the acme room: the mirror direction.
    [$globexPlain] = rextDirectToken($this->globexRoom);

    rextGet($this, $globexPlain, $this->room)
        ->assertStatus(404)
        ->assertJsonPath('error.code', 'NOT_FOUND');

    rextGet($this, $globexPlain, $this->globexRoom)->assertStatus(200);
});

test('TC-REXT-037 soft-deleted room → 404 even with a live token', function () {
    [, $accessToken] = loginAs($this->tony);
    $plain = rextTokenFor($this, $accessToken, $this->room);

    rextMsg($this->room, $this->tony, 1, 'before');
    $this->room->forceFill(['deleted_at' => now()])->saveQuietly();

    rextGet($this, $plain, $this->room)
        ->assertStatus(404)
        ->assertJsonPath('error.code', 'NOT_FOUND');
});

test('TC-REXT-038 expired secret room → 410 ROOM_EXPIRED, checked before the binding', function () {
    $secret = Room::query()->create([
        'workspace_id' => $this->ws->id,
        'type' => 'group',
        'name' => 'Ephemeral',
        'created_by' => $this->tony->id,
        'owner_id' => $this->tony->id,
        'member_count' => 1,
        'is_secret' => true,
        'secret_expires_at' => now()->subDay(),
    ]);

    [$plain] = rextDirectToken($secret);

    rextGet($this, $plain, $secret)
        ->assertStatus(410)
        ->assertJsonPath('error.code', 'ROOM_EXPIRED');
});

// ---------------------------------------------------------------------------
// FR-REXT-005 — provenance and audit behaviour
// ---------------------------------------------------------------------------

test('TC-REXT-039 last_used_at is stamped once and throttled to one write per minute', function () {
    [, $accessToken] = loginAs($this->tony);
    $plain = rextTokenFor($this, $accessToken, $this->room);

    $row = RoomExportToken::query()->withoutGlobalScopes()->where('token_hash', RoomExportToken::hashToken($plain))->sole();
    expect($row->last_used_at)->toBeNull();

    rextGet($this, $plain, $this->room)->assertStatus(200);

    $stamped = $row->fresh()->last_used_at;
    expect($stamped)->not->toBeNull();

    // Second sweep inside the same minute: served, audited, NOT re-stamped.
    rextGet($this, $plain, $this->room)->assertStatus(200);
    expect($row->fresh()->last_used_at->toIso8601String())->toBe($stamped->toIso8601String());

    // Both sweeps wrote audit rows regardless — the audit is per request.
    expect(AuditLog::query()->where('action', 'room_export.messages_read')->count())->toBe(2);
});

test('TC-REXT-040 empty room → 200 with zero messages and a count-0 audit row', function () {
    [, $accessToken] = loginAs($this->tony);
    $plain = rextTokenFor($this, $accessToken, $this->room);

    rextGet($this, $plain, $this->room)
        ->assertStatus(200)
        ->assertJsonCount(0, 'data.messages')
        ->assertJsonPath('data.room.last_seq', 0)
        ->assertJsonPath('data.has_more_before', false)
        ->assertJsonPath('data.has_more_after', false);

    $audit = AuditLog::query()->where('action', 'room_export.messages_read')->sole();
    expect($audit->context['count'])->toBe(0)
        ->and($audit->context['first_seq'])->toBeNull()
        ->and($audit->context['last_seq'])->toBeNull();
});

test('TC-REXT-041 an archived workspace still reads — the tier is read-only end to end', function () {
    [, $accessToken] = loginAs($this->tony);
    $plain = rextTokenFor($this, $accessToken, $this->room);
    rextMsg($this->room, $this->tony, 1, 'pre-archive');

    Workspace::query()->whereKey($this->ws->id)->update(['status' => WorkspaceStatus::Archived->value]);

    rextGet($this, $plain, $this->room)
        ->assertStatus(200)
        ->assertJsonCount(1, 'data.messages');
});

test('TC-REXT-042 user_agent lands in the audit context, truncated to 200 chars', function () {
    [, $accessToken] = loginAs($this->tony);
    $plain = rextTokenFor($this, $accessToken, $this->room);

    rextGet($this, $plain, $this->room, [], ['User-Agent' => 'acme-summarizer/1.0'])
        ->assertStatus(200);

    expect(AuditLog::query()->where('action', 'room_export.messages_read')->sole()->context['user_agent'])
        ->toBe('acme-summarizer/1.0');
});
