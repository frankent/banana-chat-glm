<?php

use App\Domain\Ai\ContextBuilder;
use App\Domain\Ai\TokenEstimator;
use App\Events\AiEvent;
use App\Jobs\GenerateAiReply;
use App\Jobs\ReapStuckAiGenerations;
use App\Models\AiConversation;
use App\Models\AiMessage;
use App\Models\AiProvider;
use App\Models\AiUsageDaily;
use App\Models\User;
use App\Models\Workspace;
use App\Services\SettingsService;
use Illuminate\Support\Facades\Crypt;
use Illuminate\Support\Facades\Event;
use Illuminate\Support\Facades\Http;
use Illuminate\Support\Facades\Redis;
use Illuminate\Support\Str;

/**
 * DEC-109 — GenerateAiReply has $tries=2; a worker killed at the process
 * level (timeout/OOM) never reaches fail(), so the pair stays pending/streaming
 * and the conversation answers 409 forever. The reaper finalizes what the
 * queue lost (TC-AI-128/129).
 */
beforeEach(function () {
    $this->tony = User::factory()->create();
    $this->ws = Workspace::factory()->create();
});

function hangingAssistant(AiConversation $conversation, User $user, Workspace $ws, int $seq): AiMessage
{
    $question = AiMessage::create([
        'conversation_id' => $conversation->id, 'user_id' => $user->id, 'workspace_id' => $ws->id,
        'seq' => $seq, 'role' => 'user', 'content' => 'ถามคำถาม', 'status' => 'completed',
    ]);

    return AiMessage::create([
        'conversation_id' => $conversation->id, 'user_id' => $user->id, 'workspace_id' => $ws->id,
        'seq' => $seq + 1, 'role' => 'assistant', 'content' => null, 'status' => 'streaming',
        'parent_message_id' => $question->id,
    ]);
}

function backdate(AiMessage $message, int $minutes): void
{
    AiMessage::whereKey($message->id)->update(['updated_at' => now()->subMinutes($minutes)]);
}

test('TC-AI-128 reaper finalizes a stuck generation and tells the user', function () {
    Event::fake([AiEvent::class]);
    $conversation = AiConversation::create(['user_id' => $this->tony->id, 'last_message_at' => now()]);
    $stuck = hangingAssistant($conversation, $this->tony, $this->ws, 1);
    backdate($stuck, 31); // past ReapStuckAiGenerations::STUCK_AFTER_MINUTES
    Redis::set("ai:cancel:{$stuck->id}", '1');

    (new ReapStuckAiGenerations)->handle();

    $stuck->refresh();
    expect($stuck->status)->toBe('failed')
        ->and($stuck->error_code)->toBe('AI_PROVIDER_ERROR')
        ->and($stuck->completed_at)->not->toBeNull()
        ->and(Redis::exists("ai:cancel:{$stuck->id}"))->toBe(0)
        ->and(AiMessage::where('conversation_id', $conversation->id)
            ->whereIn('status', ['pending', 'streaming'])->count())->toBe(0); // 409 guard cleared

    Event::assertDispatched(AiEvent::class, fn (AiEvent $e) => $e->name === 'ai.message.failed');
});

test('TC-AI-130 a queued job that arrives after the reaper never resurrects a failed row', function () {
    Event::fake([AiEvent::class]);
    Http::fake();
    AiProvider::create([
        'name' => 'reap-test-'.Str::ulid(), 'provider_type' => 'openai_compatible',
        'base_url' => 'https://ai.test/v1', 'api_key_encrypted' => Crypt::encryptString('sk-test'),
        'model' => 'test-model', 'window_size' => 20000, 'max_output_tokens' => 4096,
        'is_enabled' => true, 'is_default' => true,
    ]);
    $conversation = AiConversation::create(['user_id' => $this->tony->id, 'last_message_at' => now()]);
    $question = AiMessage::create([
        'conversation_id' => $conversation->id, 'user_id' => $this->tony->id, 'workspace_id' => $this->ws->id,
        'seq' => 1, 'role' => 'user', 'content' => 'ถามคำถาม', 'status' => 'completed',
    ]);
    $reaped = AiMessage::create([
        'conversation_id' => $conversation->id, 'user_id' => $this->tony->id, 'workspace_id' => $this->ws->id,
        'seq' => 2, 'role' => 'assistant', 'content' => null, 'status' => 'failed',
        'error_code' => 'AI_PROVIDER_ERROR', 'parent_message_id' => $question->id,
    ]);

    (new GenerateAiReply($reaped->id))->handle(
        app(ContextBuilder::class), app(TokenEstimator::class), app(SettingsService::class),
    );

    expect($reaped->refresh()->status)->toBe('failed')
        ->and(AiMessage::where('conversation_id', $conversation->id)
            ->whereIn('status', ['pending', 'streaming'])->count())->toBe(0);
    Http::assertNothingSent();
});

test('TC-AI-129 reaper leaves live generations alone and stays idempotent', function () {
    Event::fake([AiEvent::class]);
    $liveConv = AiConversation::create(['user_id' => $this->tony->id, 'last_message_at' => now()]);
    $live = hangingAssistant($liveConv, $this->tony, $this->ws, 1);
    backdate($live, 29); // within the threshold — attempt 2 may still be running

    (new ReapStuckAiGenerations)->handle();
    (new ReapStuckAiGenerations)->handle();

    expect($live->refresh()->status)->toBe('streaming')
        ->and(AiUsageDaily::messagesToday($this->tony->id, 'UTC'))->toBe(0);

    Event::assertNotDispatched(AiEvent::class, fn (AiEvent $e) => $e->name === 'ai.message.failed');
});
