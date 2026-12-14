<?php

namespace App\Filament\Resources;

use App\Domain\Admin\ModerationService;
use App\Domain\RoomExport\RoomExportTokenService;
use App\Models\Room;
use App\Models\RoomExportToken;
use App\Models\User;
use App\Models\Workspace;
use Filament\Forms\Components\DateTimePicker;
use Filament\Forms\Components\Select;
use Filament\Forms\Components\TextInput;
use Filament\Forms\Form;
use Filament\Notifications\Notification;
use Filament\Resources\Resource;
use Filament\Tables\Actions\Action;
use Filament\Tables\Actions\CreateAction;
use Filament\Tables\Columns\TextColumn;
use Filament\Tables\Filters\SelectFilter;
use Filament\Tables\Filters\TernaryFilter;
use Filament\Tables\Table;
use Illuminate\Database\Eloquent\Builder;
use Illuminate\Support\Carbon;
use Illuminate\Support\Facades\DB;

/**
 * FR-REXT-006 / DEC-107 — the system-admin surface for room export tokens.
 *
 * The MEMBER tier (API-248..250) lets a room's admin issue and revoke the
 * room's own tokens; THIS resource is the cross-workspace ops view: see every
 * token everywhere, and revoke when an integration leaks or an offboarded
 * admin's token outlives them. Issuance is the same service call as the member
 * tier (RoomExportTokenService) — one code path, one audit shape — with
 * ModerationService::authorize() re-checking is_system_admin + status Active
 * per call, the PublicChatApiKeyResource precedent, so the actor is authorised
 * through the service rather than trusted from the panel session.
 *
 * A plain Resource, not BrowseResource, because it exists to ISSUE and REVOKE
 * (same documented contract as FR-PCHAT-032): issuance is the table-header
 * CreateAction with ->using(), edit/delete denied individually.
 *
 * ==== THE PLAINTEXT TOKEN — SAME DISCIPLINE AS THE PARTNER SECRET ==========
 * It exists in plaintext for exactly one moment: inside the CreateAction's
 * ->using(), on its way into the persistent one-time notification below.
 * Never a table column (the list shows '****'.$token_last4), never a form
 * field, never an audit context (the service records the token ULID + name),
 * never read back out of token_hash — the model $hidden's it and no field ever
 * surfaces the digest. A holder who loses the token rotates it.
 */
class RoomExportTokenResource extends Resource
{
    protected static ?string $model = RoomExportToken::class;

    protected static ?string $navigationIcon = 'heroicon-o-arrow-down-tray';

    protected static ?string $navigationGroup = 'System';

    protected static ?string $modelLabel = 'Room export token';

    protected static ?string $pluralModelLabel = 'Room export tokens';

    protected static ?string $slug = 'room-export-tokens';

    /** Editing a credential in place is meaningless — rotate instead. */
    public static function canEdit($record): bool
    {
        return false;
    }

    /**
     * FR-REXT-006: revocation is a row UPDATE precisely so the audit trail and
     * the token's room provenance survive. Hard deletion would destroy both.
     */
    public static function canDelete($record): bool
    {
        return false;
    }

    public static function canDeleteAny(): bool
    {
        return false;
    }

    /** Cross-workspace admin view; WorkspaceContext is never set in the panel. */
    public static function getEloquentQuery(): Builder
    {
        return parent::getEloquentQuery()->withoutGlobalScopes();
    }

    /** Only ever used by the header CreateAction's modal. */
    public static function form(Form $form): Form
    {
        return $form->schema([
            // ONE room select, labelled "room · workspace" — no workspace
            // cascade to get out of sync. Soft-deleted rooms are not issuable.
            Select::make('room_id')
                ->label('ห้อง')
                ->options(fn (): array => self::roomOptions())
                ->searchable()
                ->required(),
            TextInput::make('name')
                ->label('ชื่อ (อ้างอิงภายใน)')
                ->required()
                ->maxLength(80),
            DateTimePicker::make('expires_at')
                ->label('หมดอายุ (เว้นว่าง = ไม่หมดอายุ)')
                ->seconds(false),
        ]);
    }

    public static function table(Table $table): Table
    {
        return $table
            ->defaultSort('created_at', 'desc')
            ->columns([
                TextColumn::make('workspace.name')->label('Workspace')->searchable(),
                TextColumn::make('room.name')
                    ->label('Room')
                    ->searchable()
                    ->placeholder(fn (RoomExportToken $record): string => 'DM'),
                TextColumn::make('name')->searchable(),
                // token_last4 is DISPLAY-ONLY (the '****abcd' hint), exactly
                // like public_chat_api_keys.secret_last4 — not the credential.
                TextColumn::make('token_last4')
                    ->label('Token')
                    ->formatStateUsing(fn ($state): string => '****'.$state)
                    ->copyable(false),
                TextColumn::make('createdBy.username')->label('Issued by')->placeholder('—')->toggleable(),
                TextColumn::make('last_used_at')->dateTime('Y-m-d H:i')->placeholder('Never'),
                TextColumn::make('expires_at')->dateTime('Y-m-d H:i')->placeholder('No expiry'),
                TextColumn::make('revoked_at')
                    ->label('State')
                    ->badge()
                    ->formatStateUsing(fn ($state, RoomExportToken $record): string => match (true) {
                        $record->isRevoked() => 'Revoked',
                        $record->isExpired() => 'Expired',
                        default => 'Active',
                    })
                    ->color(fn ($state, RoomExportToken $record): string => match (true) {
                        $record->isRevoked() => 'danger',
                        $record->isExpired() => 'gray',
                        default => 'success',
                    }),
                TextColumn::make('created_at')->dateTime('Y-m-d H:i')->sortable(),
            ])
            ->filters([
                SelectFilter::make('workspace_id')->label('Workspace')
                    ->options(fn (): array => Workspace::query()->orderBy('name')->pluck('name', 'id')->all()),
                SelectFilter::make('room_id')->label('Room')
                    ->options(fn (): array => self::roomOptions()),
                TernaryFilter::make('revoked')
                    ->label('Revoked')
                    ->placeholder('Any')
                    ->trueLabel('Revoked')
                    ->falseLabel('Not revoked')
                    ->queries(
                        true: fn (Builder $q): Builder => $q->whereNotNull('revoked_at'),
                        false: fn (Builder $q): Builder => $q->whereNull('revoked_at'),
                        blank: fn (Builder $q): Builder => $q,
                    ),
            ])
            ->headerActions([
                // FR-REXT-006 — issuance. A TABLE header action, not a
                // page-level one: the list page deliberately registers none
                // (ListPublicChatApiKeys precedent).
                CreateAction::make('issueToken')
                    ->label('ออก export token')
                    ->modalHeading('ออก Room export token')
                    ->modalSubmitActionLabel('ออก token')
                    ->createAnother(false)
                    ->using(function (array $data): RoomExportToken {
                        $moderation = app(ModerationService::class);
                        $moderation->authorize(self::admin());

                        $room = Room::query()
                            ->withoutGlobalScopes()
                            ->whereNull('deleted_at')
                            ->findOrFail($data['room_id']);

                        $result = app(RoomExportTokenService::class)->issue(
                            $room,
                            (string) $data['name'],
                            self::admin(),
                            isset($data['expires_at']) ? Carbon::parse((string) $data['expires_at']) : null,
                        );

                        self::sendTokenOnce($result['plain_token'], $room);

                        return $result['token'];
                    })
                    // Replaced by the one-time token notification below.
                    ->successNotification(null),
            ])
            ->actions([
                Action::make('revoke')
                    ->label('Revoke')
                    ->color('danger')
                    ->icon('heroicon-o-no-symbol')
                    ->requiresConfirmation()
                    ->modalDescription('Token นี้จะอ่านห้องไม่ได้อีกทันที (401 REXT_TOKEN_INVALID) — ประวัติการอ่านใน audit log remains และห้องไม่ได้ถูกปิด')
                    ->visible(fn (RoomExportToken $record): bool => ! $record->isRevoked())
                    ->action(function (RoomExportToken $record): void {
                        app(ModerationService::class)->authorize(self::admin());
                        app(RoomExportTokenService::class)->revoke($record, self::admin());
                    }),

                Action::make('rotate')
                    ->label('Rotate')
                    ->color('warning')
                    ->icon('heroicon-o-arrow-path')
                    ->requiresConfirmation()
                    ->modalDescription('เพิกถอน token เดิมและออกใหม่ — token ใหม่จะแสดงเพียงครั้งเดียว; วันหมดอายุเดิมถูก carry มาถ้ายังไม่เลยกำหนด มิฉะนั้นจะไม่มีหมดอายุ')
                    ->visible(fn (RoomExportToken $record): bool => ! $record->isRevoked())
                    ->action(function (RoomExportToken $record): void {
                        $moderation = app(ModerationService::class);
                        $moderation->authorize(self::admin());

                        $admin = self::admin();
                        $service = app(RoomExportTokenService::class);
                        $room = $record->room()->withoutGlobalScopes()->firstOrFail();

                        // Expiry carries over only while still in the future —
                        // copying a past deadline would mint an already-dead
                        // token, and dropping it silently would extend a
                        // deliberately time-boxed credential forever.
                        $expiresAt = $record->expires_at !== null && $record->expires_at->isFuture()
                            ? $record->expires_at
                            : null;

                        DB::transaction(function () use ($record, $room, $admin, $service, $expiresAt): void {
                            $service->revoke($record, $admin);

                            $result = $service->issue($room, $record->name, $admin, $expiresAt);

                            self::sendTokenOnce($result['plain_token'], $room);
                        });
                    }),
            ])
            ->bulkActions([]);
    }

    /**
     * The panel actor. auth('admin')->user() is non-null by the time any
     * action fires (the panel's own login gate), but the return type is the
     * contract the service and the moderator both consume.
     */
    protected static function admin(): User
    {
        return auth('admin')->user();
    }

    /**
     * @return array<string, string>
     */
    protected static function roomOptions(): array
    {
        return Room::query()
            ->withoutGlobalScopes()
            ->whereNull('deleted_at')
            ->with('workspace:id,name')
            ->orderBy('name')
            ->get(['id', 'workspace_id', 'name', 'type'])
            ->mapWithKeys(fn (Room $room): array => [
                $room->id => ($room->name ?? 'DM').' · '.($room->workspace?->name ?? '—'),
            ])
            ->all();
    }

    /**
     * The "server-side only" warning rides in the notification itself, not
     * only in the docs (MANDATORY graft 10 shape): the natural integrator
     * mistake is wiring the token into browser JavaScript, which ships it to
     * every visitor of the summarizer's page.
     *
     * ->persistent() keeps the token on screen until dismissed (the
     * UserResource temp-password / FR-PCHAT-032 precedent); the no-store
     * coverage is Livewire's global back-button-cache middleware, asserted the
     * same way TC-PCHAT-048 does.
     */
    protected static function sendTokenOnce(string $plainToken, Room $room): void
    {
        Notification::make('rext_token')
            ->title('บันทึก token นี้ทันที — จะไม่แสดงอีก')
            ->body(
                $plainToken.PHP_EOL.PHP_EOL
                ."ใช้กับ:  GET /api/v1/export/rooms/{$room->id}/messages\n"
                .'Header:  Authorization: Bearer <token>  (server-side only — '
                .'ห้ามใช้จาก JavaScript ในเบราว์เซอร์)  ·  อ่านได้ห้องนี้เท่านั้น '
                .'จนกว่าจะ rotate หรือ revoke'
            )
            ->persistent()
            ->success()
            ->send();
    }

    public static function getPages(): array
    {
        return ['index' => RoomExportTokenResource\Pages\ListRoomExportTokens::route('/')];
    }
}
