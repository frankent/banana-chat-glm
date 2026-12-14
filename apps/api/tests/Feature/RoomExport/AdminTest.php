<?php

use App\Filament\Resources\RoomExportTokenResource;
use App\Filament\Resources\RoomExportTokenResource\Pages\ListRoomExportTokens;
use App\Models\AuditLog;
use App\Models\Message;
use App\Models\Room;
use App\Models\RoomExportToken;
use App\Models\Workspace;
use Illuminate\Contracts\Http\Kernel;
use Illuminate\Support\Facades\DB;
use Livewire\Features\SupportDisablingBackButtonCache\DisableBackButtonCacheMiddleware;
use Livewire\Livewire;

/**
 * FR-REXT-001/006, DEC-107 — the Filament admin surface for export tokens.
 *
 * §12.4 coverage in this file:
 *   TC-REXT-050 issueToken action → plaintext shown exactly once (notification
 *              only), sha256 at rest, audit row, and the token leaks into no
 *              model serialisation, component state, rendered table or page
 *   TC-REXT-051 the panel response that can render a one-time token carries
 *              Cache-Control: no-store
 *   TC-REXT-052 revoke action → revoked_at set, audit row, the token's reads
 *              401 from then on, action hidden — and the ROW survives
 *   TC-REXT-053 rotate action → old revoked + one new plaintext notified; a
 *              FUTURE expiry carries over
 *   TC-REXT-054 rotate does not resurrect an ALREADY-EXPIRED deadline
 *   TC-REXT-055 the resource never exposes edit or delete; index-only page
 *
 * Pest loads every test file into ONE process — helpers are guarded, and
 * pchatAdmin() (PublicChat/AdminTest.php) is REUSED, never redefined.
 */
if (! function_exists('rextPullNotifiedToken')) {
    /**
     * The plaintext token Filament put in the one-time notification, read
     * from the session entry the framework itself pulls. Null when no
     * notification carried a `rex_` token.
     */
    function rextPullNotifiedToken(): ?string
    {
        foreach (session()->get('filament.notifications') ?? [] as $notification) {
            if (preg_match('/rex_[0-9a-f]{64}/', (string) ($notification['body'] ?? ''), $m) === 1) {
                return $m[0];
            }
        }

        return null;
    }
}

beforeEach(function () {
    $this->admin = pchatAdmin();

    $this->ws = Workspace::factory()->create(['slug' => 'acme']);
    $this->room = Room::query()->create([
        'workspace_id' => $this->ws->id,
        'type' => 'group',
        'name' => 'Engineering',
        'created_by' => $this->admin->id,
        'owner_id' => $this->admin->id,
        'member_count' => 1,
    ]);
});

test('TC-REXT-050 issuing from the panel shows the plaintext exactly once and leaks it nowhere else', function () {
    $component = Livewire::test(ListRoomExportTokens::class)
        ->callTableAction('issueToken', data: ['room_id' => $this->room->id, 'name' => 'stakeholder summarizer'])
        ->assertHasNoTableActionErrors();

    $token = RoomExportToken::query()->withoutGlobalScopes()->firstOrFail();
    $plain = rextPullNotifiedToken();

    // Shown once, in the one-time notification, and it is the real token —
    // the digest at rest is its sha256, never the value itself (DEC-107).
    expect($plain)->not->toBeNull()
        ->and($plain)->toMatch('/^rex_[0-9a-f]{64}$/')
        ->and($token->token_hash)->toBe(hash('sha256', $plain))
        ->and($token->token_last4)->toBe(substr($plain, -4))
        ->and($token->room_id)->toBe($this->room->id)
        ->and($token->created_by)->toBe($this->admin->id);

    // The server-side-only warning rides in the notification itself.
    $body = collect(session('filament.notifications'))->pluck('body')->implode("\n");
    expect($body)->toContain('server-side only')
        ->and($body)->toContain('/api/v1/export/rooms/'.$this->room->id.'/messages');

    // NOT in the audit trail — token ULID + name only, never the value, never
    // the digest (a lookup key beside the row id would be an enumeration gift).
    $audit = AuditLog::query()->get();
    expect($audit->toJson())->not->toContain($plain)
        ->and($audit->toJson())->not->toContain($token->token_hash)
        ->and($audit->where('action', 'room_export.token_issued')->count())->toBe(1)
        ->and(DB::table('room_export_tokens')->count())->toBe(1);

    // NOT in the model's serialisation ($hidden), NOT in the component's
    // persisted Livewire state, NOT in the rendered table.
    expect($token->toJson())->not->toContain($plain)
        ->and($token->toArray())->not->toHaveKey('token_hash')
        ->and(json_encode($component->instance()->all()))->not->toContain($plain)
        ->and($component->html())->not->toContain($plain);

    // Shown EXACTLY once: the framework pulls the session entry on render.
    session()->pull('filament.notifications');
    expect(rextPullNotifiedToken())->toBeNull();

    // A fresh page load shows only the masked hint.
    Livewire::test(ListRoomExportTokens::class)
        ->assertCanSeeTableRecords([$token])
        ->assertDontSee($plain)
        ->assertSee('****'.$token->token_last4);

    $this->get('/admin/room-export-tokens')
        ->assertOk()
        ->assertDontSee($plain);

    // And it really WORKS as a credential — the admin path mints a usable one.
    Message::factory()->create([
        'room_id' => $this->room->id,
        'workspace_id' => $this->ws->id,
        'sender_id' => $this->admin->id,
        'seq' => 1,
        'body' => 'hello',
    ]);

    $this->getJson('/api/v1/export/rooms/'.$this->room->id.'/messages', ['Authorization' => "Bearer {$plain}"])
        ->assertStatus(200)
        ->assertJsonCount(1, 'data.messages');
});

test('TC-REXT-051 the panel response that can render a one-time token carries Cache-Control: no-store', function () {
    $response = $this->get('/admin/room-export-tokens')->assertOk();

    expect($response->headers->get('Cache-Control'))->toContain('no-store')
        ->and($response->headers->get('Pragma'))->toBe('no-cache');

    // Same reasoning as TC-PCHAT-048: the notification rides a separate
    // /livewire/update response, covered because the header comes from the
    // GLOBAL http-kernel middleware — assert the registration, not the hope.
    expect(app(Kernel::class)->hasMiddleware(DisableBackButtonCacheMiddleware::class))->toBeTrue();
});

test('TC-REXT-052 revoke action — the row survives, reads 401, action hides', function () {
    $component = Livewire::test(ListRoomExportTokens::class)
        ->callTableAction('issueToken', data: ['room_id' => $this->room->id, 'name' => 'summarizer'])
        ->assertHasNoTableActionErrors();

    $token = RoomExportToken::query()->withoutGlobalScopes()->firstOrFail();
    $plain = rextPullNotifiedToken();
    session()->pull('filament.notifications');

    // Prove it reads first, then revoke from the panel.
    $this->getJson('/api/v1/export/rooms/'.$this->room->id.'/messages', ['Authorization' => "Bearer {$plain}"])
        ->assertStatus(200);

    Livewire::test(ListRoomExportTokens::class)
        ->callTableAction('revoke', $token)
        ->assertHasNoTableActionErrors();

    expect($token->fresh()->isRevoked())->toBeTrue()
        ->and(AuditLog::query()->where('action', 'room_export.token_revoked')->where('target_id', $token->id)->exists())->toBeTrue();

    // Revoked → 401, and the ROW is still there (audit provenance survives;
    // revocation is an UPDATE by design — FR-PCHAT-032 precedent).
    $this->getJson('/api/v1/export/rooms/'.$this->room->id.'/messages', ['Authorization' => "Bearer {$plain}"])
        ->assertStatus(401)
        ->assertJsonPath('error.code', 'REXT_TOKEN_INVALID');

    expect(RoomExportToken::query()->withoutGlobalScopes()->whereKey($token->id)->exists())->toBeTrue();

    Livewire::test(ListRoomExportTokens::class)
        ->assertTableActionHidden('revoke', $token->fresh())
        ->assertCanSeeTableRecords([$token->fresh()]);
});

test('TC-REXT-053 rotate revokes the old token, notifies one new plaintext, carries a FUTURE expiry only', function () {
    // Future expiry carries over.
    $timed = Room::query()->create([
        'workspace_id' => $this->ws->id,
        'type' => 'group',
        'name' => 'Design',
        'created_by' => $this->admin->id,
        'owner_id' => $this->admin->id,
        'member_count' => 1,
    ]);

    Livewire::test(ListRoomExportTokens::class)
        ->callTableAction('issueToken', data: [
            'room_id' => $timed->id,
            'name' => 'design digest',
            'expires_at' => now()->addDays(14)->toDateTimeString(),
        ])
        ->assertHasNoTableActionErrors();

    $old = RoomExportToken::query()->withoutGlobalScopes()->where('room_id', $timed->id)->sole();
    $oldPlain = rextPullNotifiedToken();
    session()->pull('filament.notifications');

    Livewire::test(ListRoomExportTokens::class)
        ->callTableAction('rotate', $old)
        ->assertHasNoTableActionErrors();

    $new = RoomExportToken::query()->withoutGlobalScopes()->where('room_id', $timed->id)->whereKeyNot($old->id)->sole();
    $newPlain = rextPullNotifiedToken();

    expect($old->fresh()->revoked_at)->not->toBeNull()
        ->and($new->revoked_at)->toBeNull()
        ->and($new->name)->toBe('design digest')
        ->and($new->token_hash)->not->toBe($old->token_hash)
        ->and($newPlain)->not->toBeNull()
        ->and($newPlain)->not->toBe($oldPlain)
        // Future expiry CARRIES OVER — a deliberately time-boxed credential
        // must not silently become forever.
        ->and($new->expires_at?->toIso8601String())->toBe($old->expires_at?->toIso8601String())
        ->and(RoomExportToken::query()->withoutGlobalScopes()->count())->toBe(2);
});

test('TC-REXT-054 rotate does not resurrect an ALREADY-EXPIRED deadline', function () {
    // Mint a past-dated token directly — the API's after:now validation would
    // reject it, the direct row is how an already-dead token exists in prod.
    $plain = RoomExportToken::generateToken();
    $token = RoomExportToken::withoutGlobalScopes()->create([
        'workspace_id' => $this->ws->id,
        'room_id' => $this->room->id,
        'name' => 'expired one',
        'token_hash' => RoomExportToken::hashToken($plain),
        'token_last4' => substr($plain, -4),
        'expires_at' => now()->subDay(),
    ]);
    session()->pull('filament.notifications');

    Livewire::test(ListRoomExportTokens::class)
        ->callTableAction('rotate', $token)
        ->assertHasNoTableActionErrors();

    $new = RoomExportToken::query()->withoutGlobalScopes()->whereKeyNot($token->id)->sole();

    // Copying a past deadline would mint an already-dead token; dropping it
    // silently would extend a time-boxed credential forever — so: NULL expiry,
    // and the rotation itself is the reissue the operator asked for.
    expect($new->expires_at)->toBeNull()
        ->and($new->isActive())->toBeTrue()
        ->and($new->name)->toBe('expired one');
});

test('TC-REXT-055 the resource never exposes edit or delete; index-only page', function () {
    $token = RoomExportToken::withoutGlobalScopes()->create([
        'workspace_id' => $this->ws->id,
        'room_id' => $this->room->id,
        'name' => 'x',
        'token_hash' => RoomExportToken::hashToken(RoomExportToken::generateToken()),
        'token_last4' => 'abcd',
    ]);

    expect(RoomExportTokenResource::canEdit($token))->toBeFalse()
        ->and(RoomExportTokenResource::canDelete($token))->toBeFalse()
        ->and(RoomExportTokenResource::canDeleteAny())->toBeFalse()
        ->and(array_keys(RoomExportTokenResource::getPages()))->toBe(['index']);
});
