<?php

namespace App\Jobs;

use App\Domain\Ai\AiBroadcast;
use App\Models\AiMessage;
use App\Models\AiUsageDaily;
use Illuminate\Bus\Queueable;
use Illuminate\Contracts\Queue\ShouldQueue;
use Illuminate\Foundation\Bus\Dispatchable;
use Illuminate\Queue\InteractsWithQueue;
use Illuminate\Queue\SerializesModels;
use Illuminate\Support\Facades\Redis;

/**
 * DEC-109 — Horizon kills timed-out/OOM'd workers at the process level, so
 * GenerateAiReply::fail() never runs and the row stays pending/streaming,
 * wedging the conversation behind 409 AI_GENERATION_IN_PROGRESS.
 * Invariant: the reaper converges any crash point to failed.
 */
class ReapStuckAiGenerations implements ShouldQueue
{
    use Dispatchable, InteractsWithQueue, Queueable, SerializesModels;

    // worst legitimate lifetime: retry_after 730s covers attempt 1 (660s
    // timeout), then attempt 2 runs ≤660s more — ≈23 min total, so 30 min
    // has margin and never touches a live attempt (config/queue.php redis)
    public const STUCK_AFTER_MINUTES = 30;

    public function handle(): void
    {
        AiMessage::query()
            ->whereIn('status', ['pending', 'streaming'])
            ->where('updated_at', '<', now()->subMinutes(self::STUCK_AFTER_MINUTES))
            ->chunkById(100, function ($messages): void {
                foreach ($messages as $message) {
                    $message->forceFill([
                        'status' => 'failed',
                        'error_code' => 'AI_PROVIDER_ERROR',
                        'error_detail' => 'generation reaped: worker died without finalizing',
                        'completed_at' => now(),
                    ])->save();

                    AiUsageDaily::bump($message->user_id, $message->workspace_id, failed: 1);
                    Redis::del("ai:cancel:{$message->id}");
                    AiBroadcast::toUser($message->user_id, 'ai.message.failed', [
                        'conversation_id' => $message->conversation_id,
                        'message_id' => $message->id,
                        'error_code' => 'AI_PROVIDER_ERROR',
                    ]);
                }
            });
    }
}
