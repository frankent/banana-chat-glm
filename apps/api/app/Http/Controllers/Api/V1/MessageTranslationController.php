<?php

namespace App\Http\Controllers\Api\V1;

use App\Domain\Ai\AiGate;
use App\Domain\Ai\AiProviderException;
use App\Domain\Message\MessageTranslator;
use App\Domain\Room\RoomPolicy;
use App\Exceptions\ApiException;
use App\Http\Controllers\Controller;
use App\Models\AiProvider;
use App\Models\AiUsageDaily;
use App\Models\Message;
use App\Models\Room;
use App\Models\User;
use App\Services\SettingsService;
use Illuminate\Cache\LockTimeoutException;
use Illuminate\Http\JsonResponse;
use Illuminate\Http\Request;

/**
 * API-260 — FR-TR / DEC-110 message translation. The server reads the
 * message itself (the client never sends text), so access control is
 * server-side: membership, gate/consent, quota, then the provider call.
 * Viewer-private: the response is the only artifact — no rows, no
 * broadcast, no notification.
 */
class MessageTranslationController extends Controller
{
    public function __construct(
        private readonly AiGate $gate,
        private readonly SettingsService $settings,
        private readonly MessageTranslator $translator,
        private readonly RoomPolicy $policy,
    ) {}

    public function store(Request $request, string $roomId, string $messageId): JsonResponse
    {
        $data = $request->validate([
            'target_language' => ['required', 'string', 'max:10'],
        ]);

        $room = Room::query()->whereNull('deleted_at')->findOrFail($roomId);
        /** @var User $user */
        $user = $request->user();
        $this->policy->membershipOrFail($room, $user);

        [$provider, $error] = $this->gate->resolve($user->id, $room->workspace_id);
        if ($error !== null) {
            throw $this->gateError($error);
        }

        $message = Message::query()
            ->where('room_id', $room->id)
            ->findOrFail($messageId);

        $targetLanguage = strtolower(trim($data['target_language']));
        if (! in_array($targetLanguage, MessageTranslator::LANGUAGES, true)) {
            throw ApiException::translationLanguageUnsupported();
        }

        if ($room->is_secret || ! MessageTranslator::translatable($message)) {
            throw ApiException::translationNotTranslatable();
        }

        if (mb_strlen((string) $message->body) > $this->settings->int('ai.max_message_chars')) {
            throw new ApiException('AI_MESSAGE_TOO_LONG', 'ข้อความยาวเกินกำหนด', 422);
        }

        $used = AiUsageDaily::messagesToday($user->id, $user->timezone ?? 'UTC');
        if ($used >= $this->dailyLimit($provider)) {
            $resets = now($user->timezone ?? 'UTC')->endOfDay()->utc();

            throw new ApiException('AI_QUOTA_EXCEEDED', 'AI error: AI_QUOTA_EXCEEDED', 429, [
                'resets_at' => $resets->toIso8601String(),
            ]);
        }

        $breaker = $this->translator->breaker();
        if ($breaker->isOpen()) {
            throw new ApiException('AI_PROVIDER_ERROR', 'AI error: AI_PROVIDER_ERROR', 503, [
                'retry_after_seconds' => max(1, $breaker->openRemaining()),
            ]);
        }

        try {
            $result = $this->translator->translate($user->id, $message, $targetLanguage);
            $breaker->recordSuccess();
        } catch (LockTimeoutException) {
            throw ApiException::translationInProgress();
        } catch (AiProviderException $e) {
            $breaker->recordFailure($e->errorCode);

            throw match ($e->errorCode) {
                'AI_PROVIDER_TIMEOUT' => new ApiException('AI_PROVIDER_TIMEOUT', 'AI error: AI_PROVIDER_TIMEOUT', 504),
                'AI_CONTEXT_OVERFLOW' => new ApiException('AI_MESSAGE_TOO_LONG', 'ข้อความยาวเกินกำหนด', 422),
                default => new ApiException('AI_PROVIDER_ERROR', 'AI error: AI_PROVIDER_ERROR', 503),
            };
        }

        if (! $result['deduped']) {
            AiUsageDaily::bump($user->id, $room->workspace_id, messages: 0, tokensIn: $result['tokens_in'], tokensOut: $result['tokens_out']);
        }

        return response()->json(['data' => [
            'message_id' => $message->id,
            'target_language' => $targetLanguage,
            'translated_text' => $result['translated_text'],
            'source_version' => (int) $message->edit_count,
        ]]);
    }

    /** Same mapping AiController::requireGate uses: no provider → 503, denial → 403. */
    private function gateError(string $error): ApiException
    {
        return match ($error) {
            'AI_PROVIDER_NOT_CONFIGURED' => new ApiException($error, "AI error: {$error}", 503),
            default => new ApiException($error, "AI error: {$error}", 403),
        };
    }

    private function dailyLimit(?AiProvider $provider): int
    {
        return $provider?->daily_message_limit_per_user
            ?? $this->settings->int('ai.daily_message_limit_per_user');
    }
}
