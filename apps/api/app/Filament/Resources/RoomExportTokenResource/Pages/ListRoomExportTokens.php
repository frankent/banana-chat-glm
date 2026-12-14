<?php

namespace App\Filament\Resources\RoomExportTokenResource\Pages;

use App\Filament\Resources\RoomExportTokenResource;
use Filament\Resources\Pages\ListRecords;

/**
 * FR-REXT-006 / DEC-107.
 *
 * NO page-level CreateAction here, on purpose — the same design as
 * ListPublicChatApiKeys: issuance is the TABLE header CreateAction registered
 * in RoomExportTokenResource::table(), because a page-level create needs a
 * create page and would raw-insert a row with no token_hash. The one-time
 * plaintext notification rides Livewire's global no-store coverage, asserted
 * by the admin tests the same way TC-PCHAT-048 asserts it for partner keys.
 */
class ListRoomExportTokens extends ListRecords
{
    protected static string $resource = RoomExportTokenResource::class;
}
