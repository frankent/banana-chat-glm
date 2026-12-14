<?php

namespace App\Filament\Pages;

use Filament\Actions\Action;
use Filament\Pages\Page;
use Illuminate\Support\Facades\File;

/**
 * FR-ADM-017 — a concise, human- and AI-agent-readable integration guide for
 * Room Export (FR-REXT), reachable from /admin. The sibling of FR-ADM-016 and
 * deliberately the same contract: a curated SUMMARY, not a second copy of the
 * truth. The exhaustive, code-verified reference lives in
 * resources/docs/room-export/README.md (under resources/ — not the repo root —
 * for the same prod-build-context reason: the build context is apps/api, and
 * the guide has to ship inside the built image to be downloadable in prod),
 * with a runnable Bruno collection beside it. Both the guide and openapi.yaml
 * are offered as direct downloads, so there is exactly one place each fact
 * can drift.
 */
class RoomExportIntegration extends Page
{
    protected static ?string $navigationIcon = 'heroicon-o-archive-box-arrow-down';

    protected static ?string $navigationGroup = 'System';

    protected static ?string $navigationLabel = 'Export guide';

    protected static ?string $title = 'Room export integration';

    protected static string $view = 'filament.pages.room-export-integration';

    /** The example on this page is illustrative for whichever env renders it. */
    public function baseUrl(): string
    {
        return rtrim((string) config('app.url'), '/');
    }

    /** Host including a non-default port (e.g. dev's :8000) — a bare PHP_URL_HOST would drop it. */
    public function baseHost(): string
    {
        $url = $this->baseUrl();
        $host = (string) parse_url($url, PHP_URL_HOST);
        $port = parse_url($url, PHP_URL_PORT);

        return $port !== null ? "{$host}:{$port}" : $host;
    }

    /** @return array{path: string, exists: bool, updated_at: ?string} */
    public function guideMeta(): array
    {
        $path = base_path('resources/docs/room-export/README.md');

        return [
            'path' => $path,
            'exists' => File::exists($path),
            'updated_at' => File::exists($path) ? date('Y-m-d', File::lastModified($path)) : null,
        ];
    }

    /**
     * The rows an integrator hits first — machine tier first, then the one
     * member-tier code that surprises people (a plain room member cannot mint
     * tokens). The full table lives in the downloadable guide's §8.
     *
     * @return list<array{code: string, http: string, meaning: string, action: string}>
     */
    public function commonErrors(): array
    {
        return [
            ['code' => 'REXT_TOKEN_INVALID', 'http' => '401', 'meaning' => 'Bearer missing, malformed, unknown, revoked — or its workspace is gone. All of those share this ONE code on purpose: an unauthenticated prober must not learn which tokens exist.', 'action' => 'Check the header spelling (`Authorization: Bearer rex_…` + 64 lowercase hex, no trailing whitespace); confirm the token was issued and not revoked. A 401 on a token that worked yesterday means revoked.'],
            ['code' => 'REXT_TOKEN_EXPIRED', 'http' => '401', 'meaning' => 'A known, unrevoked token past its `expires_at` — its own code because the holder always knows their own expiry.', 'action' => 'Read `details.expires_at`; reissue (API-249 or the Filament list) and update your secret store.'],
            ['code' => 'REXT_ROOM_MISMATCH', 'http' => '403', 'meaning' => 'The token is valid but was issued for a DIFFERENT room than the one in the path — one token reads exactly one room.', 'action' => 'Copy the `room_id` from the issue response into the path; never re-derive it.'],
            ['code' => 'ROOM_EXPIRED', 'http' => '410', 'meaning' => 'The room is an expired secret room — checked BEFORE the mismatch guard, so a dead room never answers 403.', 'action' => 'The room itself is gone; same 410 the member timeline gives. Point the integration at a live room.'],
            ['code' => 'ROOM_FORBIDDEN', 'http' => '403', 'meaning' => 'Member tier (API-248..250): the caller is not a room admin+, workspace admin+/owner, or system admin.', 'action' => 'Issuance is administration, not participation — a plain room member cannot mint a token for the room they chat in. Ask a room/ws admin, or issue via Filament.'],
            ['code' => 'RATE_LIMITED', 'http' => '429', 'meaning' => 'A named limiter tripped: `export-read` 120/min per token (keyed on sha1 of the bearer), `export-issue` 10/min per user.', 'action' => 'Back off per Retry-After / details.retry_after_seconds. A 30 s poll loop fits the read budget with room to backfill.'],
        ];
    }

    protected function getHeaderActions(): array
    {
        return [
            Action::make('downloadGuide')
                ->label('Download full guide (.md)')
                ->icon('heroicon-o-arrow-down-tray')
                ->color('gray')
                ->action(fn () => response()->download(
                    base_path('resources/docs/room-export/README.md'),
                    'room-export-integration-guide.md',
                    ['Content-Type' => 'text/markdown; charset=UTF-8'],
                )),
            Action::make('downloadOpenApi')
                ->label('Download OpenAPI (.yaml)')
                ->icon('heroicon-o-arrow-down-tray')
                ->color('gray')
                ->action(fn () => response()->download(
                    base_path('openapi.yaml'),
                    'room-export-openapi.yaml',
                    ['Content-Type' => 'application/yaml; charset=UTF-8'],
                )),
        ];
    }
}
