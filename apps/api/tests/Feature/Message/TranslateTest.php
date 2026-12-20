<?php

use App\Events\MessageCreated;
use App\Events\MessageDeleted;
use App\Events\MessageReactionsChanged;
use App\Events\MessageUpdated;
use App\Models\AiProvider;
use App\Models\AiUsageDaily;
use App\Models\Message;
use App\Models\Room;
use App\Models\RoomMember;
use App\Models\User;
use App\Models\Workspace;
use App\Services\SettingsService;
use Illuminate\Http\Client\ConnectionException;
use Illuminate\Support\Facades\Crypt;
use Illuminate\Support\Facades\Event;
use Illuminate\Support\Facades\Http;
use Illuminate\Support\Str;

/**
 * TC-TR-005..007, 019, 024, 025 — POST /rooms/{room}/messages/{message}/translate
 * (FR-TR, API-260): viewer-private translation through the AI provider stack —
 * gate/consent, quota, dedup, error mapping, no message rows, no broadcasts.
 */
beforeEach(function () {
    config(['ai.retry_backoff' => false]);

    $this->tony = User::factory()->create(['username' => 'tony', 'ai_consented_at' => now()]);
    $this->somchai = User::factory()->create(['username' => 'somchai', 'ai_consented_at' => now()]);
    $this->outsider = User::factory()->create(['username' => 'outsider', 'ai_consented_at' => now()]);

    $this->ws = Workspace::factory()->create(['slug' => 'acme']);
    foreach ([$this->tony, $this->somchai, $this->outsider] as $i => $user) {
        $this->ws->members()->attach($user->id, ['role' => $i === 0 ? 'owner' : 'member']);
    }
    $this->room = trRoom($this->ws, [$this->tony, $this->somchai]);
    $this->secretRoom = trRoom($this->ws, [$this->tony], ['is_secret' => true]);
    $this->provider = trProviderRow();

    [, $this->tTok] = loginAs($this->tony);
    [, $this->sTok] = loginAs($this->somchai);
    [, $this->oTok] = loginAs($this->outsider);

    $this->msg = trMessage($this->room, $this->tony, 'Hello, how is the sprint going?');
});

function trRoom(Workspace $ws, array $members, array $extra = []): Room
{
    $room = Room::query()->create([
        'workspace_id' => $ws->id, 'type' => 'group', 'name' => 'R'.Str::random(4),
        'created_by' => $members[0]->id, 'owner_id' => $members[0]->id,
        'member_count' => count($members), 'last_message_at' => now(),
    ] + $extra);
    foreach ($members as $i => $user) {
        RoomMember::query()->create([
            'room_id' => $room->id, 'user_id' => $user->id, 'workspace_id' => $ws->id,
            'role' => $i === 0 ? 'owner' : 'member', 'added_by' => $members[0]->id,
        ]);
    }

    return $room;
}

function trMessage(Room $room, User $sender, ?string $body, array $extra = []): Message
{
    $message = Message::query()->create(array_merge([
        'room_id' => $room->id,
        'workspace_id' => $room->workspace_id,
        'sender_id' => $sender->id,
        'seq' => $room->last_seq + 1,
        'type' => 'text',
        'body' => $body,
        'client_message_id' => (string) Str::uuid(),
    ], $extra));
    $room->increment('last_seq');

    return $message;
}

function trProviderRow(): AiProvider
{
    return AiProvider::create([
        'name' => 'Z.AI GLM '.Str::ulid(),
        'provider_type' => 'openai_compatible',
        'base_url' => 'https://ai.test/v1',
        'api_key_encrypted' => Crypt::encryptString('sk-test'),
        'api_key_last4' => 'test',
        'model' => 'glm-5.2',
        'model_source' => 'custom',
        'window_size' => 200000,
        'max_output_tokens' => 4096,
        'temperature' => 0.7,
        'is_enabled' => true,
        'is_default' => true,
    ]);
}

/** count provider hits; reply with the request's own echoed target language */
function trProvider(?string $reply = null, int $status = 200): object
{
    $counter = new stdClass;
    $counter->hits = 0;
    Http::fake(['*/chat/completions' => function ($request) use (&$counter, $reply, $status) {
        $counter->hits++;
        if ($status !== 200) {
            return Http::response(['error' => ['message' => 'down']], $status);
        }

        return Http::response(['choices' => [['message' => ['content' => $reply ?? 'คำตอบแปล']]], 'usage' => ['prompt_tokens' => 30, 'completion_tokens' => 12]], 200);
    }]);
    $counter->reset = fn () => $counter->hits = 0;

    return $counter;
}

function trTranslate($t, string $token, string $roomId, string $messageId, string $lang = 'th')
{
    return $t->postJson("/api/v1/rooms/{$roomId}/messages/{$messageId}/translate", ['target_language' => $lang], wsHeaders($token, 'acme'));
}

// TC-TR-005 — pure translation: provider gets ONLY system+user (no history/memories), reply returned verbatim
it('translates a message body and returns the brief response shape', function () {
    $hits = trProvider('สวัสดี สปรินต์เป็นอย่างไรบ้าง');

    $res = trTranslate($this, $this->sTok, $this->room->id, $this->msg->id);

    $res->assertOk()->assertJsonPath('data.message_id', $this->msg->id)
        ->assertJsonPath('data.target_language', 'th')
        ->assertJsonPath('data.translated_text', 'สวัสดี สปรินต์เป็นอย่างไรบ้าง')
        ->assertJsonPath('data.source_version', 0);
    expect($hits->hits)->toBe(1);
});

// TC-TR-005/006 — the prompt is translation-only: system rules, the body alone, low temperature
it('sends a translation-only prompt with the body and low temperature', function () {
    $captured = null;
    Http::fake(['*/chat/completions' => function ($request) use (&$captured) {
        $captured = json_decode((string) $request->body(), true);

        return Http::response(['choices' => [['message' => ['content' => 'แปล']]], 'usage' => ['prompt_tokens' => 1, 'completion_tokens' => 1]], 200);
    }]);

    trTranslate($this, $this->tTok, $this->room->id, $this->msg->id, 'en')->assertOk();

    expect($captured['temperature'])->toBe(0.1)
        ->and($captured['messages'])->toHaveCount(2)
        ->and($captured['messages'][0]['role'])->toBe('system')
        ->and($captured['messages'][0]['content'])->toContain('Translate the supplied message')
        ->and($captured['messages'][0]['content'])->toContain('Do not answer questions')
        ->and($captured['messages'][1]['role'])->toBe('user')
        ->and($captured['messages'][1]['content'])->toBe('Hello, how is the sprint going?');
});

// TC-TR-007 — emoji, URLs, mentions and line breaks reach the provider untouched
it('preserves emoji, urls and line breaks in the prompt body', function () {
    $captured = null;
    Http::fake(['*/chat/completions' => function ($request) use (&$captured) {
        $captured = json_decode((string) $request->body(), true);

        return Http::response(['choices' => [['message' => ['content' => 'x']]], 'usage' => ['prompt_tokens' => 1, 'completion_tokens' => 1]], 200);
    }]);
    $msg = trMessage($this->room, $this->tony, "Check @Somchai 🎉\nhttps://example.test/x?a=1&b=2\ncode `true`");

    trTranslate($this, $this->tTok, $this->room->id, $msg->id)->assertOk();

    expect($captured['messages'][1]['content'])
        ->toBe("Check @Somchai 🎉\nhttps://example.test/x?a=1&b=2\ncode `true`");
});

// TC-TR-024 — non-member denied; a member cannot translate another room's message
it('denies non-members and hides messages from other rooms', function () {
    trTranslate($this, $this->oTok, $this->room->id, $this->msg->id)
        ->assertStatus(403)->assertJsonPath('error.code', 'ROOM_NOT_MEMBER');

    $other = trRoom($this->ws, [$this->tony]);
    trTranslate($this, $this->tTok, $other->id, $this->msg->id)
        ->assertStatus(404)->assertJsonPath('error.code', 'NOT_FOUND');
});

// TC-TR-013 (backend half) — consent is required like every AI surface
it('requires AI consent', function () {
    $noConsent = User::factory()->create(['username' => 'noconsent']);
    $this->ws->members()->attach($noConsent->id, ['role' => 'member']);
    RoomMember::query()->create(['room_id' => $this->room->id, 'user_id' => $noConsent->id, 'workspace_id' => $this->ws->id, 'role' => 'member', 'added_by' => $this->tony->id]);
    [, $tok] = loginAs($noConsent);

    trTranslate($this, $tok, $this->room->id, $this->msg->id)
        ->assertStatus(403)->assertJsonPath('error.code', 'AI_CONSENT_REQUIRED');
});

it('maps ai-disabled and workspace-not-allowed to 403', function () {
    app(SettingsService::class)->set('ai.enabled', false);
    trTranslate($this, $this->tTok, $this->room->id, $this->msg->id)
        ->assertStatus(403)->assertJsonPath('error.code', 'AI_DISABLED');

    app(SettingsService::class)->set('ai.enabled', true);
    $this->provider->forceFill(['allowed_workspace_ids' => ['other-ws']])->save();
    trTranslate($this, $this->tTok, $this->room->id, $this->msg->id)
        ->assertStatus(403)->assertJsonPath('error.code', 'AI_WORKSPACE_NOT_ALLOWED');
});

it('maps a missing provider to 503', function () {
    AiProvider::query()->delete();

    trTranslate($this, $this->tTok, $this->room->id, $this->msg->id)
        ->assertStatus(503)->assertJsonPath('error.code', 'AI_PROVIDER_NOT_CONFIGURED');
});

// TC-TR scope table — system/deleted/file/empty bodies and secret rooms are not translatable
it('rejects non-translatable messages with 422', function () {
    $cases = [
        'system' => trMessage($this->room, $this->tony, null, ['type' => 'system', 'system_event' => ['event' => 'member_added']]),
        'deleted' => tap(trMessage($this->room, $this->tony, 'gone'), fn ($m) => $m->forceFill(['deleted_at' => now()])->save()),
        'file' => trMessage($this->room, $this->tony, 'see attached', ['type' => 'file']),
        'empty' => trMessage($this->room, $this->tony, null),
    ];
    foreach ($cases as $msg) {
        trTranslate($this, $this->tTok, $this->room->id, $msg->id)
            ->assertStatus(422)->assertJsonPath('error.code', 'TR_NOT_TRANSLATABLE');
    }

    trTranslate($this, $this->tTok, $this->secretRoom->id, trMessage($this->secretRoom, $this->tony, 'secret')->id)
        ->assertStatus(422)->assertJsonPath('error.code', 'TR_NOT_TRANSLATABLE');
});

it('translates image and video captions', function () {
    $hits = trProvider('คำบรรยายแปล');
    $caption = trMessage($this->room, $this->tony, 'The dashboard after the fix', ['type' => 'image']);

    trTranslate($this, $this->tTok, $this->room->id, $caption->id)
        ->assertOk()->assertJsonPath('data.translated_text', 'คำบรรยายแปล');
    expect($hits->hits)->toBe(1);
});

it('rejects unsupported target languages with 422', function () {
    trProvider();
    trTranslate($this, $this->tTok, $this->room->id, $this->msg->id, 'klingon')
        ->assertStatus(422)->assertJsonPath('error.code', 'TR_LANGUAGE_UNSUPPORTED');
});

it('rejects oversized bodies with 422', function () {
    trProvider();
    $limit = app(SettingsService::class)->int('ai.max_message_chars');
    $huge = trMessage($this->room, $this->tony, str_repeat('a', $limit + 1));

    trTranslate($this, $this->tTok, $this->room->id, $huge->id)
        ->assertStatus(422)->assertJsonPath('error.code', 'AI_MESSAGE_TOO_LONG');
});

// FR-AI-010 reuse — the shared daily AI quota applies
it('counts against the daily ai quota', function () {
    trProvider();
    app(SettingsService::class)->set('ai.daily_message_limit_per_user', 1);
    AiUsageDaily::bump($this->somchai->id, $this->ws->id, messages: 1);

    trTranslate($this, $this->sTok, $this->room->id, $this->msg->id)
        ->assertStatus(429)->assertJsonPath('error.code', 'AI_QUOTA_EXCEEDED');
});

it('maps provider 5xx failures to 503', function () {
    trProvider(status: 500);

    trTranslate($this, $this->tTok, $this->room->id, $this->msg->id)
        ->assertStatus(503)->assertJsonPath('error.code', 'AI_PROVIDER_ERROR');
});

it('maps provider timeouts to 504', function () {
    Http::fake(['*/chat/completions' => fn () => throw new ConnectionException('timed out')]);

    trTranslate($this, $this->tTok, $this->room->id, $this->msg->id)
        ->assertStatus(504)->assertJsonPath('error.code', 'AI_PROVIDER_TIMEOUT');
});

it('rejects an empty provider answer as a provider failure', function () {
    trProvider(reply: '');
    trTranslate($this, $this->tTok, $this->room->id, $this->msg->id)
        ->assertStatus(503)->assertJsonPath('error.code', 'AI_PROVIDER_ERROR');
});

// TC-TR-024 — concurrent identical requests converge on one provider call
it('deduplicates identical requests per user, message and language', function () {
    $hits = trProvider('คำเดียวกัน');

    trTranslate($this, $this->sTok, $this->room->id, $this->msg->id)->assertOk();
    trTranslate($this, $this->sTok, $this->room->id, $this->msg->id)->assertOk();
    trTranslate($this, $this->sTok, $this->room->id, $this->msg->id, 'en')->assertOk();

    expect($hits->hits)->toBe(2);
});

// TC-TR-019/025 — viewer-private: no message rows, no room-visible events
it('creates no message rows and dispatches no message events', function () {
    trProvider('แปลแล้ว');
    Event::fake([MessageCreated::class, MessageUpdated::class, MessageDeleted::class, MessageReactionsChanged::class]);
    $before = Message::query()->count();

    trTranslate($this, $this->sTok, $this->room->id, $this->msg->id)->assertOk();

    expect(Message::query()->count())->toBe($before);
    Event::assertNothingDispatched();
});

// FR-AI token accounting — usage lands on ai_usage_daily
it('records token usage for the translation', function () {
    trProvider('แปลแล้ว');
    trTranslate($this, $this->sTok, $this->room->id, $this->msg->id)->assertOk();

    $usage = AiUsageDaily::today($this->somchai->id, 'UTC');
    expect($usage['tokens'])->toBe(42);
});

// source_version tracks edits (TC-TR-014 backend half)
it('reports the message edit count as source_version', function () {
    trProvider('แปลแล้ว');
    $edited = tap(trMessage($this->room, $this->tony, 'edited body'), fn ($m) => $m->forceFill(['edited_at' => now(), 'edit_count' => 3])->save());

    trTranslate($this, $this->tTok, $this->room->id, $edited->id)
        ->assertOk()->assertJsonPath('data.source_version', 3);
});
