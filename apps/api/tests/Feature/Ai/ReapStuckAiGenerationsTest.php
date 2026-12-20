<?php

use App\Events\AiEvent;
use App\Jobs\ReapStuckAiGenerations;
use App\Models\AiConversation;
use App\Models\AiMessage;
use App\Models\AiUsageDaily;
use App\Models\User;
use App\Models\Workspace;
use Illuminate\Support\Facades\Event;
use Illuminate\Support\Facades\Redis;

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
